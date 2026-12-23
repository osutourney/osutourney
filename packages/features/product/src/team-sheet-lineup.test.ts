import { describe, expect, it } from 'vitest';
import { generateLineupForBeatmap, lineupCandidates, rankLineupCandidates } from './team-sheet-lineup.js';

describe('generateLineupForBeatmap', () => {
  it('ranks by comfort/scores and splits starters/subs by roster cap', () => {
    const ranked = rankLineupCandidates([
      { playerId: 'p1', playerName: 'A', comfort: 9, bestScore: 900_000, avgScore: 800_000, avgAccuracy: 98, playCount: 3 },
      { playerId: 'p2', playerName: 'B', comfort: 4, bestScore: null, avgScore: null, avgAccuracy: null, playCount: 0 },
      { playerId: 'p3', playerName: 'C', comfort: 8, bestScore: 700_000, avgScore: 650_000, avgAccuracy: 95, playCount: 2 },
    ]);
    expect(ranked.map((row) => row.playerId)).toEqual(['p1', 'p3', 'p2']);

    const lineup = generateLineupForBeatmap('b1', ranked, 2);
    expect(lineup.starterPlayerIds).toEqual(['p1', 'p3']);
    expect(lineup.substitutePlayerIds).toEqual(['p2']);
  });
});

describe('lineupCandidates', () => {
  // Roster ids cross user ids on purpose: rows must be read as the user's.
  const roster = [
    { player_id: 2, user_id: 1, name: 'Ana' },
    { player_id: 1, user_id: 2, name: 'Bo' },
  ];

  it('finds comfort by user id, as the web saves it', () => {
    const rows = lineupCandidates(roster, 50, [
      { player_id: 1, beatmap_id: 50, comfort: 9 },
      { player_id: '2', beatmap_id: '50', comfort: 3 },
      { player_id: 2, beatmap_id: 51, comfort: 10 },
    ], []);
    expect(rows.map((row) => [row.playerName, row.comfort])).toEqual([['Ana', 9], ['Bo', 3]]);
    expect(generateLineupForBeatmap(50, rows, 1)).toMatchObject({
      starterPlayerIds: [2],
      substitutePlayerIds: [1],
    });
  });

  it('prefers the user id of imported scores and skips missing values', () => {
    const [ana, bo] = lineupCandidates(roster, 50, [], [
      { player_id: 2, user_id: 1, beatmap_id: 50, score: 800_000, accuracy: 0.98 },
      { player_id: 1, beatmap_id: 50, score: 600_000, accuracy: 0 },
    ]);
    expect(ana).toMatchObject({ bestScore: 800_000, avgScore: 700_000, avgAccuracy: 0.98, playCount: 2 });
    expect(bo).toMatchObject({ bestScore: null, playCount: 0 });
  });

  it('counts accuracy as a 0-1 fraction', () => {
    const base = { comfort: 5, bestScore: 500_000, avgScore: 500_000, playCount: 1 };
    const ranked = rankLineupCandidates([
      { ...base, playerId: 1, playerName: 'percent', avgAccuracy: 90 },
      { ...base, playerId: 2, playerName: 'fraction', avgAccuracy: 0.99 },
    ]);
    expect(ranked[0]?.playerName).toBe('fraction');
  });
});
