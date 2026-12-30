import type { DbPair } from '@osutourney/database';
import { rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { teamSheets, teamWorkspaces } from '@osutourney/database/product';
import { players, teams } from '@osutourney/database/roster';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@osutourney/audit', () => ({ emitDomainEvent: vi.fn(async () => undefined) }));
import { createProductStore, ProductService } from '../../index.js';
import { stubSources } from '../sources.fixture.js';

/** Tables as lists; conditions are not evaluated, so each holds just the rows the case needs. */
function setup(input: {
  roundBeatmaps?: Record<string, number[]>; roster?: unknown[]; rounds?: unknown[]; mappools?: unknown[];
}) {
  const sheet = {
    id: 1, team_id: 2, name: 'default', version: 1,
    content: { comforts: [
      { player_id: 10, beatmap_id: 50, comfort: 2 },
      { player_id: 20, beatmap_id: 50, comfort: 9 },
    ] } as Record<string, unknown>,
  };
  const rows = new Map<unknown, unknown[]>([
    [teamSheets, [sheet]],
    [teams, [{ id: 2, edition_id: 3 }]],
    [teamWorkspaces, [{ id: 4, team_id: 2, settings: { roundBeatmaps: input.roundBeatmaps ?? {} } }]],
    [mappools, input.mappools ?? [{ id: 1, published: true }]],
    [rounds, input.rounds ?? []],
    [beatmaps, [{ id: 50, mappool_id: 1, slot: 'NM1', index: 0, title: 'Song', artist: null, osuBeatmapId: 900, metadata: { coverUrl: 'https://x/c.jpg' } }]],
    [players, input.roster ?? [
      { id: 100, user_id: 10 },
      { id: 200, user_id: 20 },
    ]],
    [users, [{ id: 10, username: 'Ana' }, { id: 20, username: 'Bo' }]],
    [editions, [{ teamSize: 1 }]],
  ]);
  const query = (found: unknown[]): unknown => Object.assign(Promise.resolve(found), {
    innerJoin: () => query(found), leftJoin: () => query(found), where: () => query(found), orderBy: () => query(found), for: () => query(found), limit: () => query(found),
  });
  const dbRead = { select: () => ({ from: (table: unknown) => query(rows.get(table) ?? []) }) };
  const update = vi.fn(() => ({ set: (values: Record<string, unknown>) => {
    Object.assign(sheet, values);
    return { where: () => ({ returning: async () => [sheet] }) };
  } }));
  const dbWrite = { update, transaction: async (run: (tx: unknown) => Promise<unknown>) => run({ ...dbRead, update }) };
  const service = new ProductService(createProductStore({ dbRead, dbWrite } as unknown as DbPair), vi.fn(async () => undefined), undefined, 'https://app.test', stubSources());
  return { service, sheet, update };
}

describe('getWorkspaceByTeam', () => {
  it('gives the osu! id and cover of the edition maps in the rounds', async () => {
    const { service } = setup({ roundBeatmaps: { 1: [50] } });
    expect((await service.getWorkspaceByTeam(2))?.round_maps).toEqual({
      50: {
        osu_beatmap_id: 900, beatmapSetId: null, cover: 'https://x/c.jpg', songUrl: null, bpm: null, duration: null,
      },
    });
  });
});

describe('what the edition keeps private', () => {
  it('leaves out rounds that are off and maps of unpublished pools', async () => {
    const { service } = setup({
      roundBeatmaps: { 1: [50, 60], 2: [60] },
      rounds: [{ id: 1, settings: {} }, { id: 2, settings: { enabled: false } }],
      // The double answers both reads of maps with the same row: the one of the hidden pool.
      mappools: [{ id: 7, published: false }],
    });
    const workspace = await service.getWorkspaceByTeam(2);
    expect(workspace?.settings).toEqual({ roundBeatmaps: { 1: [60] } });
    expect((await service.viewTeamSheet(1)).content).toEqual({ comforts: [] });
    await expect(service.upsertRound(4, { round_id: 2, name: 'Final' })).rejects.toThrow('Round not found');
  });

  it('does not open the sheet of an unpublished pool', async () => {
    const { service, sheet } = setup({ mappools: [{ published: false }] });
    sheet.name = '7';
    await expect(service.viewTeamSheet(1)).rejects.toThrow('Team sheet not found');
  });
});

describe('generateLineups', () => {
  it('works on the main sheet, with the maps of the team rounds', async () => {
    const { service, sheet } = setup({ roundBeatmaps: { 1: [50] } });
    const [entry] = await service.generateLineups(1, { beatmap_id: 50 });
    expect(entry).toMatchObject({ starter_player_names: ['Bo'], substitute_player_names: ['Ana'] });
    expect(sheet.content.lineup).toMatchObject([
      { beatmap_id: 50, starter_player_ids: [200], substitute_player_ids: [100] },
    ]);
  });

  it('saves nothing without maps on the sheet or without a roster', async () => {
    for (const input of [{}, { roundBeatmaps: { 1: [50] }, roster: [] }]) {
      const { service, update } = setup(input);
      expect(await service.generateLineups(1)).toEqual([]);
      expect(update).not.toHaveBeenCalled();
    }
  });
});
