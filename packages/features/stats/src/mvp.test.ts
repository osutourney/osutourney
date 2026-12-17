import { describe, expect, it } from 'vitest';
import { rankRoundMvp } from './mvp.js';

describe('rankRoundMvp', () => {
  it('ranks by average score then accuracy then maps played', () => {
    const result = rankRoundMvp([
      { player_id: 1, team_id: 10, score: 900_000, accuracy: 0.98 },
      { player_id: 1, team_id: 10, score: 800_000, accuracy: 0.96 },
      { player_id: 2, team_id: 11, score: 850_000, accuracy: 0.99 },
      { player_id: 2, team_id: 11, score: 850_000, accuracy: 0.99 },
      { player_id: 3, team_id: 12, score: 1_000_000, accuracy: 1, countsForMatch: false },
    ], 3);

    expect(result.map((row) => row.player_id)).toEqual([2, 1]);
    expect(result[0]).toMatchObject({ rank: 1, avgScore: 850_000, mapsPlayed: 2 });
    expect(result[1]?.avgScore).toBe(850_000);
  });

  it('ignores non-counting maps and returns at most topN', () => {
    const result = rankRoundMvp([
      { player_id: 5, team_id: null, score: 100, accuracy: null },
      { player_id: 6, team_id: null, score: 90, accuracy: 0.9 },
      { player_id: 7, team_id: null, score: 80, accuracy: 0.8 },
      { player_id: 8, team_id: null, score: 70, accuracy: 0.7 },
    ], 2);
    expect(result).toHaveLength(2);
    expect(result[0]?.player_id).toBe(5);
  });
});
