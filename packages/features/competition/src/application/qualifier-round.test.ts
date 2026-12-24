import { describe, expect, it } from 'vitest';
import { buildQualifierResult } from './qualifier-round.js';

type Scores = Record<string, number>;

/** Two players per team: osu id `<team>1` and `<team>2`. */
const players = [1, 2, 3, 4].flatMap((team) => [1, 2].map((n) => ({
  player_id: team * 10 + n, team_id: team, osu_id: `${team}${n}`,
})));
const teams = [1, 2, 3, 4].map((id) => ({ id, seed: id }));

function lobby(status: string, maps: Array<[beatmapId: string, scores: Scores]>, matchScores: never[] | Array<{
  index: number; team_id: number; score: number; details?: unknown;
}> = []) {
  return {
    status,
    matchScores,
    settings: {
      qualifier_maps: maps.map(([beatmapId, scores]) => ({
        beatmapId, scores: Object.entries(scores).map(([osuId, score]) => ({ osuId, score })),
      })),
    },
  };
}

const build = (input: Partial<Parameters<typeof buildQualifierResult>[0]>) => buildQualifierResult({
  roundSettings: { code: 'qualifiers', seedingMethod: 'percent_max', status: 'ongoing' },
  lobbies: [], players, teams, topN: 2, ...input,
});

// Team 1 led a weak lobby, teams 3 and 4 a strong one played in another map order.
const weak = lobby('finished', [
  ['100', { 11: 450_000, 12: 450_000, 21: 50_000, 22: 50_000 }],
  ['200', { 11: 50_000, 12: 50_000, 21: 40_000, 22: 40_000 }],
]);
const strong = lobby('finished', [
  ['200', { 31: 395_000, 32: 395_000, 41: 300_000, 42: 300_000 }],
  ['100', { 31: 400_000, 32: 400_000, 41: 300_000, 42: 300_000 }],
]);

describe('qualifier round seeds', () => {
  it('compares teams across lobbies and applies the top N once', () => {
    const result = build({ lobbies: [weak, strong] });
    expect(result.standings.map((row) => [row.teamId, row.rank, row.advances])).toEqual([
      [3, 1, true], [4, 2, true], [1, 3, false], [2, 4, false],
    ]);
    expect(result.final).toBe(true);
    expect(result.advanced_team_ids).toEqual([3, 4]);
  });

  it('ranks Zipf placements over the whole field', () => {
    const result = build({
      lobbies: [weak, strong],
      roundSettings: { seedingMethod: 'zipf', status: 'ongoing' },
    });
    // Two maps: 1 / (place + 1.8). Team 3 is 2nd and 1st, team 1 is 1st and 3rd.
    expect(result.standings.map((row) => row.teamId)).toEqual([3, 1, 4, 2]);
    expect(result.standings[0]!.score).toBeCloseTo(1 / 3.8 + 1 / 2.8, 10);
  });

  it('stays provisional while teams are missing or a lobby is running', () => {
    expect(build({ lobbies: [weak] })).toMatchObject({ final: false, advanced_team_ids: [] });
    expect(build({ lobbies: [weak, { ...strong, status: 'ongoing' }] }).final).toBe(false);
  });

  it('is final when staff closes it or its dates end', () => {
    expect(build({ lobbies: [weak], roundSettings: { qualifier: { closed: true } } }))
      .toMatchObject({ final: true, closed: true, advanced_team_ids: [1, 2] });
    expect(build({ lobbies: [weak], roundSettings: { status: 'finished' } }).final).toBe(true);
    expect(build({ roundSettings: { status: 'finished' } }).final).toBe(false);
  });

  it('keeps the best attempt by default and adds them up when asked', () => {
    const twice = lobby('finished', [['100', { 11: 10 }], ['100', { 11: 30 }]]);
    const score = (scoringMode?: string) => build({
      lobbies: [twice], roundSettings: { seedingMethod: 'cumulative_score', scoringMode },
    }).standings[0]!.score;
    expect([score(), score('sum'), score('average')]).toEqual([30, 40, 20]);
  });

  it('prefers stored match scores, where staff corrections and imports land', () => {
    const corrected = lobby('finished', [['100', { 11: 10, 21: 20 }]], [
      { index: 0, team_id: 1, score: 99, details: { osuBeatmapId: '100' } },
      { index: 0, team_id: 2, score: 20, details: { osuBeatmapId: '100' } },
    ]);
    const cumulative = { seedingMethod: 'cumulative_score' };
    expect(build({ lobbies: [corrected], roundSettings: cumulative }).standings[0]).toMatchObject({ teamId: 1, score: 99 });
    // An incomplete store (one of two maps) falls back to the referee log.
    const partial = { ...lobby('finished', [['100', { 11: 10 }], ['200', { 11: 5 }]]), matchScores: [corrected.matchScores[0]!] };
    expect(build({ lobbies: [partial], roundSettings: cumulative }).standings[0]?.score).toBe(15);
  });

  it('gives no seed to teams of another division', () => {
    const result = build({ lobbies: [weak, strong], teams: teams.slice(0, 2) });
    expect(result.standings.map((row) => row.teamId)).toEqual([1, 2]);
  });
});
