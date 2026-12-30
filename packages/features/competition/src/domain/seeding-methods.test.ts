import { describe, expect, it } from 'vitest';
import {
  computeSeedingScores,
  SEEDING_METHODS,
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

describe('published formulas', () => {
  const scoresByEntity = { a: [900_000, 400_000, 700_000], b: [800_000, 600_000, 500_000], c: [500_000, 500_000, 900_000] };
  const values = (version: number) => Object.fromEntries(SEEDING_METHODS.map((method) => [
    method,
    computeSeedingScores({ scoresByEntity }, method, version).map((row) => Math.round(row.seedingScore * 1000) / 1000),
  ]));

  // These values are public and results depend on them. A change here needs a new version.
  it('version 1 never changes', () => {
    expect(values(1)).toMatchInlineSnapshot(`
      {
        "average_placement": [
          -2,
          -2,
          -2,
        ],
        "average_score": [
          666666.667,
          633333.333,
          633333.333,
        ],
        "cumulative_score": [
          2000000,
          1900000,
          1900000,
        ],
        "percent_difference": [
          2.444,
          2.444,
          2.389,
        ],
        "percent_max": [
          2.444,
          2.444,
          2.389,
        ],
        "sum_of_placements": [
          -6,
          -6,
          -6,
        ],
        "z_percentile": [
          1.447,
          1.626,
          1.473,
        ],
        "z_sum": [
          -0.199,
          0.32,
          -0.121,
        ],
        "zipf": [
          0.592,
          0.592,
          0.592,
        ],
      }
    `);
  });

  it('version 2 never changes', () => {
    expect(values(2)).toMatchInlineSnapshot(`
      {
        "average_placement": [
          -2,
          -2,
          -2,
        ],
        "average_score": [
          666666.667,
          633333.333,
          633333.333,
        ],
        "cumulative_score": [
          2000000,
          1900000,
          1900000,
        ],
        "percent_difference": [
          1.5,
          1.75,
          1.5,
        ],
        "percent_max": [
          2.444,
          2.444,
          2.389,
        ],
        "sum_of_placements": [
          -6,
          -6,
          -6,
        ],
        "z_percentile": [
          1.447,
          1.626,
          1.473,
        ],
        "z_sum": [
          -0.199,
          0.32,
          -0.121,
        ],
        "zipf": [
          0.592,
          0.592,
          0.592,
        ],
      }
    `);
  });
});
