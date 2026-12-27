import { describe, expect, it } from 'vitest';
import { rankQualifierRound, readLobbyPlayerRuns, type QualifierRun } from './qualifier-round.js';
import { buildSeedBreakdown, seedListWithoutScores, type SeedTeamInfo } from './seed-breakdown.js';

const player = (id: number) => ({
  player_id: id, osu_id: String(id), username: `p${id}`, avatar_url: null, country: 'MX', rank: 100 * id,
});
const team = (id: number, seed: number | null, ...ids: number[]): SeedTeamInfo => ({
  team_id: id, name: `Team ${id}`, logo_url: null, countries: ['MX'], seed, players: ids.map(player),
});
const map = (key: string, slot: string) => ({
  key, osu_beatmap_id: Number(key), slot, title: null, artist: null, difficulty: null,
});
const maps = [map('100', 'NM1'), map('200', 'HD1')];

const playerRuns = [
  { player: '1', map: '100', score: 500 }, { player: '2', map: '100', score: 300 },
  { player: '1', map: '200', score: 100 }, { player: '2', map: '200', score: 100 },
  { player: '3', map: '100', score: 400 }, { player: '4', map: '100', score: 300 },
  { player: '3', map: '200', score: 600 },
];
const owner: Record<string, number> = { 1: 1, 2: 1, 3: 2, 4: 2 };
const teamRuns = Object.values(playerRuns.reduce<Record<string, QualifierRun>>((all, run) => {
  const entity = `team:${owner[run.player]}`;
  const row = all[`${entity}|${run.map}`] ??= { entity, map: run.map, score: 0 };
  row.score += run.score;
  return all;
}, {}));

const build = (extra: QualifierRun[] = []) => {
  const standings = rankQualifierRound({ runs: teamRuns, seedingMethod: 'cumulative_score', topN: 1 });
  return buildSeedBreakdown({
    standings, teamRuns: [...teamRuns, ...extra], playerRuns, maps, teams: [team(1, 1, 1, 2), team(2, 2, 3, 4, 5)],
  });
};

describe('seed breakdown', () => {
  it('gives each team its place per map and the seed of the round', () => {
    const [first, second] = build();
    expect(first).toMatchObject({
      team_id: 2, seed: 1, advances: true, total_score: 1300, average_score: 650, average_map_seed: 1.5, maps_played: 2,
    });
    expect(first!.maps).toEqual([
      { slot: 'NM1', osu_beatmap_id: 100, score: 700, seed: 2 },
      { slot: 'HD1', osu_beatmap_id: 200, score: 600, seed: 1 },
    ]);
    expect(second).toMatchObject({ team_id: 1, seed: 2, advances: false, maps: [{ seed: 1 }, { seed: 2 }] });
  });

  it('seeds players against the whole round, and equal scores share a place', () => {
    const [first, second] = build();
    expect(first!.players.map((row) => [row.player_id, row.seed, row.maps_played])).toEqual([
      [3, 1, 2], [4, 2, 1], [5, null, 0],
    ]);
    expect(second!.players.map((row) => row.maps.map((entry) => entry.seed))).toEqual([[1, 2], [3, 2]]);
  });

  it('leaves out teams that have no seed in the round', () => {
    expect(build([{ entity: 'team:9', map: '100', score: 9_999 }])[1]!.maps[0]!.seed).toBe(1);
  });

  it('lists the seeds staff set when nobody played qualifiers', () => {
    const rows = seedListWithoutScores([team(1, null), team(2, 2, 3), team(3, 1)]);
    expect(rows.map((row) => [row.team_id, row.seed])).toEqual([[3, 1], [2, 2], [1, null]]);
    expect(rows[1]!.players[0]).toMatchObject({ player_id: 3, seed: null, maps: [] });
  });
});

describe('player scores of a lobby', () => {
  const settings = { qualifier_maps: [{ beatmapId: 100, scores: [{ osuId: '1', score: 10 }, { osuId: '2', score: 20 }] }] };
  it('prefers the stored score and completes the rest with the log', () => {
    expect(readLobbyPlayerRuns(settings, [{ index: 0, osu_id: '1', score: 99, details: { osuBeatmapId: 100 } }])).toEqual([
      { player: '1', map: '100', score: 99 }, { player: '2', map: '100', score: 20 },
    ]);
  });
});
