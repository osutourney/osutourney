import { describe, expect, it } from 'vitest';
import { buildSeedBreakdownSnapshot, seedRanksByBeatmap } from './seed-breakdown.js';

describe('seedRanksByBeatmap', () => {
  it('ranks higher scores as lower seed numbers', () => {
    const ranks = seedRanksByBeatmap([
      { playerId: 'a', beatmapId: 'm1', score: 100 },
      { playerId: 'b', beatmapId: 'm1', score: 200 },
    ]);
    expect(ranks.get('b:m1')).toBe(1);
    expect(ranks.get('a:m1')).toBe(2);
  });
});

describe('buildSeedBreakdownSnapshot', () => {
  it('builds Nest-shaped vista content', () => {
    const snapshot = buildSeedBreakdownSnapshot({
      team: { id: 't1', name: 'Alpha', seed: 2 },
      players: [{ id: 'p1', name: 'Alice', rank: 3 }],
      maps: [{ id: 'm1', slot: 'NM1', index: 0 }],
      scores: [{ playerId: 'p1', beatmapId: 'm1', score: 950_000 }],
    });
    expect(snapshot.pool).toEqual([{ beatmapId: 'm1', slot: 'NM1', label: 'NM1' }]);
    expect(snapshot.cells[0]).toEqual(expect.objectContaining({ playerId: 'p1', seed: 1, score: 950_000 }));
    expect(snapshot.avgTeamSeed).toBe(3);
  });
});
