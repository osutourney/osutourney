import {
  beatmaps, editions, mappools, players, teams, teamSheets, teamWorkspaces, type DbPair,
} from '@osutourney/database';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@osutourney/audit', () => ({ emitDomainEvent: vi.fn(async () => undefined) }));
import { ProductService } from './index.js';

/** Tables as lists; conditions are not evaluated, so each holds just the rows the case needs. */
function setup(input: { roundBeatmaps?: Record<string, number[]>; roster?: unknown[] }) {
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
    [mappools, [{ id: 7 }]],
    [beatmaps, [{ id: 50, slot: 'NM1', index: 0, title: 'Song', artist: null, osuBeatmapId: 900, metadata: { coverUrl: 'https://x/c.jpg' } }]],
    [players, input.roster ?? [
      { player_id: 100, user_id: 10, name: 'Ana' },
      { player_id: 200, user_id: 20, name: 'Bo' },
    ]],
    [editions, [{ teamSize: 1 }]],
  ]);
  const query = (found: unknown[]): unknown => Object.assign(Promise.resolve(found), {
    innerJoin: () => query(found), where: () => query(found), orderBy: () => query(found), limit: () => query(found),
  });
  const dbRead = { select: () => ({ from: (table: unknown) => query(rows.get(table) ?? []) }) };
  const update = vi.fn(() => ({ set: (values: Record<string, unknown>) => {
    Object.assign(sheet, values);
    return { where: () => ({ returning: async () => [sheet] }) };
  } }));
  const service = new ProductService({ dbRead, dbWrite: { update } } as unknown as DbPair, vi.fn(async () => undefined));
  return { service, sheet, update };
}

describe('getWorkspaceByTeam', () => {
  it('gives the osu! id and cover of the edition maps in the rounds', async () => {
    const { service } = setup({ roundBeatmaps: { 1: [50] } });
    expect((await service.getWorkspaceByTeam(2))?.round_maps).toEqual({
      50: { osu_beatmap_id: 900, beatmapSetId: null, cover: 'https://x/c.jpg' },
    });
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
