import { describe, expect, it } from 'vitest';
import { generateLineupForBeatmap, rankLineupCandidates } from './team-sheet-lineup.js';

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
