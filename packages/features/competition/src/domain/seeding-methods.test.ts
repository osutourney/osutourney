import { describe, expect, it } from 'vitest';
import {
  computeSeedingScores,
  mapPlacements,
  standardNormalCdf,
} from './seeding-methods.js';

describe('mapPlacements', () => {
  it('gives tied teams the same best place', () => {
    const places = mapPlacements([
      { id: 'a', score: 950_000 },
      { id: 'b', score: 800_000 },
      { id: 'c', score: 750_000 },
      { id: 'd', score: 750_000 },
      { id: 'e', score: 650_000 },
    ]);
    expect(places.a).toBe(1);
    expect(places.b).toBe(2);
    expect(places.c).toBe(3);
    expect(places.d).toBe(3);
    expect(places.e).toBe(5);
  });
});

describe('computeSeedingScores', () => {
  const matrix = {
    scoresByEntity: {
      a: [100, 100],
      b: [50, 150],
      c: [0, 0],
    },
  };

  it('ranks by cumulative score', () => {
    const rows = computeSeedingScores(matrix, 'cumulative_score')
      .sort((x, y) => y.seedingScore - x.seedingScore);
    expect(rows[0]?.id).toBe('a');
    expect(rows[0]?.seedingScore).toBe(200);
    expect(rows[1]?.id).toBe('b');
  });

  it('ranks by average score', () => {
    const rows = computeSeedingScores(matrix, 'average_score')
      .sort((x, y) => y.seedingScore - x.seedingScore);
    expect(rows[0]?.seedingScore).toBe(100);
  });

  it('ranks by sum of placements (lower placement better → higher seedingScore)', () => {
    const rows = computeSeedingScores(
      { scoresByEntity: { a: [10], b: [20], c: [5] } },
      'sum_of_placements',
    ).sort((x, y) => y.seedingScore - x.seedingScore);
    expect(rows.map((row) => row.id)).toEqual(['b', 'a', 'c']);
  });

  it('ranks by percent max', () => {
    const rows = computeSeedingScores(
      { scoresByEntity: { a: [100], b: [50] } },
      'percent_max',
    ).sort((x, y) => y.seedingScore - x.seedingScore);
    expect(rows[0]?.id).toBe('a');
    expect(rows[0]?.seedingScore).toBe(1);
    expect(rows[1]?.seedingScore).toBe(0.5);
  });

  it('zipf favours first place strongly', () => {
    const rows = computeSeedingScores(
      { scoresByEntity: { a: [100], b: [90], c: [80] } },
      'zipf',
    ).sort((x, y) => y.seedingScore - x.seedingScore);
    expect(rows[0]?.id).toBe('a');
    expect(rows[0]!.seedingScore).toBeGreaterThan(rows[1]!.seedingScore);
  });
});

describe('standardNormalCdf', () => {
  it('is ~0.5 at 0 and near 1 for large z', () => {
    expect(standardNormalCdf(0)).toBeCloseTo(0.5, 5);
    expect(standardNormalCdf(3)).toBeGreaterThan(0.99);
  });
});
