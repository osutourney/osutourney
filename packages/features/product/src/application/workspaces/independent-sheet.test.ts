import type { DbPair } from '@osutourney/database';
import { users } from '@osutourney/database/identity';
import { teamWorkspaces } from '@osutourney/database/product';
import { players, teams } from '@osutourney/database/roster';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@osutourney/audit', () => ({ emitDomainEvent: vi.fn(async () => undefined) }));
import { createProductStore, ProductService } from '../../index.js';
import { stubSources } from '../../domain/sources.fixture.js';

/** Tables as lists; `where` is not evaluated, so each holds just the rows the case needs. */
function setup(input: { edition_id: number | null; settings: Record<string, unknown>; users?: unknown[]; players?: unknown[] }) {
  const workspace = { id: 1, team_id: 2, settings: input.settings };
  const rows = new Map<unknown, unknown[]>([
    [teams, [{ id: 2, edition_id: input.edition_id, source: 'workspace' }]],
    [teamWorkspaces, [workspace]],
    [users, input.users ?? []],
    [players, input.players ?? []],
  ]);
  const dbRead = {
    select: () => ({ from: (table: unknown) => ({ where: () => Object.assign(
      Promise.resolve(rows.get(table) ?? []), { limit: async () => rows.get(table) ?? [] },
    ) }) }),
  };
  const locked = (table: unknown) => ({ for: () => ({ limit: async () => rows.get(table) ?? [] }) });
  const dbWrite = {
    transaction: async (run: (tx: unknown) => Promise<unknown>) => run({
      ...dbWrite, select: () => ({ from: (table: unknown) => ({ where: () => locked(table) }) }),
    }),
    update: () => ({ set: (values: { settings: Record<string, unknown> }) => {
      Object.assign(workspace, values);
      return { where: () => ({ returning: async () => [workspace] }) };
    } }),
  };
  const service = new ProductService(createProductStore({ dbRead, dbWrite } as unknown as DbPair), vi.fn(async () => undefined), undefined, 'https://app.test', stubSources());
  return { service, workspace };
}

describe('independent sheets', () => {
  it('numbers a round past every id a deleted one left behind', async () => {
    const { service, workspace } = setup({
      edition_id: null,
      settings: { rounds: [{ round_id: 1, name: 'A' }], roundBeatmapDetails: { 4: {} } },
    });
    await service.upsertRound(1, { name: 'B' });
    expect(workspace.settings.rounds).toEqual([{ round_id: 1, name: 'A' }, { round_id: 5, name: 'B' }]);
  });

  it('edits a round in its place', async () => {
    const { service, workspace } = setup({
      edition_id: null, settings: { rounds: [{ round_id: 1, name: 'A', notes: 'x' }, { round_id: 2, name: 'B' }] },
    });
    await service.upsertRound(1, { round_id: 1, name: 'C' });
    expect(workspace.settings.rounds).toEqual([{ round_id: 1, name: 'C', notes: 'x' }, { round_id: 2, name: 'B' }]);
  });

  it('adds a map with its details, once', async () => {
    const { service, workspace } = setup({ edition_id: null, settings: { rounds: [{ round_id: 1 }] } });
    await service.addOsuBeatmapToRound(1, 1, { osu_beatmap_id: 456, slot: 'NM1', title: 'Song' });
    await service.addOsuBeatmapToRound(1, 1, { osu_beatmap_id: 456, slot: 'NM2' });
    expect(workspace.settings).toMatchObject({
      roundBeatmaps: { 1: [456] },
      roundBeatmapDetails: { 1: { 456: { slot: 'NM2', title: 'Song' } } },
    });
  });

  it('edits a map in its place, keeping the notes of the team', async () => {
    const { service, workspace } = setup({ edition_id: null, settings: {
      rounds: [{ round_id: 1 }],
      roundBeatmaps: { 1: [10, 20] },
      roundBeatmapDetails: { 1: { 10: { slot: 'NM1', title: 'Old', notes: 'Warm up' } } },
    } });
    await service.addOsuBeatmapToRound(1, 1, {
      osu_beatmap_id: 30, replaces_beatmap_id: 10, slot: 'HD1', metadata: { bpm: 180 },
    });
    expect(workspace.settings).toMatchObject({ roundBeatmaps: { 1: [30, 20] } });
    expect(workspace.settings.roundBeatmapDetails).toEqual({
      1: { 30: { slot: 'HD1', notes: 'Warm up', metadata: { bpm: 180 } } },
    });
    await expect(service.addOsuBeatmapToRound(1, 1, { osu_beatmap_id: 40, replaces_beatmap_id: 99, slot: 'HD1' }))
      .rejects.toThrow('Beatmap not found');
  });

  it('rejects an unknown round and sheets that follow an edition', async () => {
    const map = { osu_beatmap_id: 456, slot: 'NM1' };
    await expect(setup({ edition_id: null, settings: {} }).service.addOsuBeatmapToRound(1, 9, map))
      .rejects.toThrow('Round not found');
    const linked = setup({ edition_id: 3, settings: { rounds: [{ round_id: 1 }] } }).service;
    await expect(linked.addOsuBeatmapToRound(1, 1, map)).rejects.toThrow('follows an edition');
    await expect(linked.upsertRound(1, { name: 'B' })).rejects.toThrow('follows an edition');
  });
});

describe('people of a sheet', () => {
  it('takes a guest off every list', async () => {
    const { service, workspace } = setup({ edition_id: null, settings: { members: [7, '8'], member_user_ids: [8, 9] } });
    await service.removeMember(1, 8);
    expect(workspace.settings).toEqual({ members: [7], member_user_ids: [9] });
  });

  it('never removes a player of the edition team', async () => {
    const { service, workspace } = setup({ edition_id: 3, settings: { members: [7, 8] }, players: [{ id: 50, user_id: 8 }] });
    await expect(service.removeMember(1, 8)).rejects.toMatchObject({ code: 'TEAM_MEMBER' });
    expect(workspace.settings).toEqual({ members: [7, 8] });
  });

  it('does not let a settings edit change them', async () => {
    const { service, workspace } = setup({ edition_id: null, settings: { members: [7, 8], owner_user_id: 7 } });
    await service.patchWorkspaceGeneral(1, { settings: { members: [7], owner_user_id: 9, appearance: { a: 1 } } });
    expect(workspace.settings).toEqual({ members: [7, 8], owner_user_id: 7, appearance: { a: 1 } });
  });
});
