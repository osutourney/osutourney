/**
 * Qualifier seeding formulas from
 * https://osu.ppy.sh/wiki/en/Tournaments/Common_seeding_methods
 *
 * Output is always “higher is better” for ranking (placements are negated).
 */

export const SEEDING_METHODS = [
  'average_score',
  'cumulative_score',
  'sum_of_placements',
  'average_placement',
  'percent_max',
  'percent_difference',
  'z_sum',
  'z_percentile',
  'zipf',
] as const;

export type SeedingMethod = (typeof SEEDING_METHODS)[number];

/**
 * The published formulas (`/docs/seeding`). A version never changes what it computes: to change a
 * formula, add a version, so results already ranked keep theirs.
 *
 * - 1: `percent_difference` counts from zero.
 * - 2: `percent_difference` counts from the lowest score of the map.
 */
export const SEEDING_FORMULA_VERSION = 2;

export type SeedingMatrix = {
  /** Entity id (osuId or team id string) → score on each map (aligned indices). */
  scoresByEntity: Record<string, number[]>;
  /** Optional positive weights per map (default 1). */
  mapWeights?: number[];
};

export type SeedingResultRow = {
  id: string;
  /** Higher is better for final sort. */
  seedingScore: number;
  /** Average of map scores (for wiki-style tiebreak). */
  averageScore: number;
};

function mapCount(matrix: SeedingMatrix): number {
  let max = 0;
  for (const scores of Object.values(matrix.scoresByEntity)) {
    max = Math.max(max, scores.length);
  }
  return max;
}

function weightAt(matrix: SeedingMatrix, index: number): number {
  const weight = matrix.mapWeights?.[index];
  return typeof weight === 'number' && weight > 0 ? weight : 1;
}

function scoreAt(scores: number[], index: number): number {
  return Number(scores[index]) || 0;
}

/** Placement on a map: 1 = best. Ties share the best (min) place. */
export function mapPlacements(values: Array<{ id: string; score: number }>): Record<string, number> {
  const sorted = [...values].sort((a, b) => b.score - a.score);
  const out: Record<string, number> = {};
  for (let i = 0; i < sorted.length; i++) {
    const row = sorted[i]!;
    if (i > 0 && row.score === sorted[i - 1]!.score) {
      out[row.id] = out[sorted[i - 1]!.id]!;
    } else {
      // number of teams with strictly higher score + 1
      const better = sorted.filter((other) => other.score > row.score).length;
      out[row.id] = better + 1;
    }
  }
  return out;
}

/** Approximate Φ(z) for the standard normal (Abramowitz & Stegun 7.1.26 via erf). */
export function standardNormalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

function erf(x: number): number {
  // Numerical Recipes approximation
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax);
  return sign * y;
}

function mean(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sampleStdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const avg = mean(values);
  const variance = values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function entities(matrix: SeedingMatrix): string[] {
  return Object.keys(matrix.scoresByEntity);
}

function columnScores(matrix: SeedingMatrix, mapIndex: number): Array<{ id: string; score: number }> {
  return entities(matrix).map((id) => ({
    id,
    score: scoreAt(matrix.scoresByEntity[id] ?? [], mapIndex),
  }));
}

/**
 * Compute per-entity seeding scores (higher = better seed) for the chosen method.
 */
export function computeSeedingScores(
  matrix: SeedingMatrix,
  method: SeedingMethod,
  version: number = SEEDING_FORMULA_VERSION,
): SeedingResultRow[] {
  const ids = entities(matrix);
  const m = mapCount(matrix);
  const totals = new Map<string, number>();
  const averages = new Map<string, number>();

  for (const id of ids) {
    totals.set(id, 0);
    const scores = matrix.scoresByEntity[id] ?? [];
    const sum = Array.from({ length: m }, (_, i) => scoreAt(scores, i) * weightAt(matrix, i))
      .reduce((acc, value) => acc + value, 0);
    const weightSum = Array.from({ length: m }, (_, i) => weightAt(matrix, i))
      .reduce((acc, value) => acc + value, 0) || 1;
    averages.set(id, sum / weightSum);
  }

  if (method === 'cumulative_score' || method === 'average_score') {
    for (const id of ids) {
      const scores = matrix.scoresByEntity[id] ?? [];
      let weightedSum = 0;
      let weightSum = 0;
      for (let i = 0; i < m; i++) {
        const weight = weightAt(matrix, i);
        weightedSum += scoreAt(scores, i) * weight;
        weightSum += weight;
      }
      totals.set(
        id,
        method === 'average_score'
          ? (weightSum > 0 ? weightedSum / weightSum : 0)
          : weightedSum,
      );
    }
  } else {
    for (let mapIndex = 0; mapIndex < m; mapIndex++) {
      const column = columnScores(matrix, mapIndex);
      const weight = weightAt(matrix, mapIndex);
      const placements = mapPlacements(column);
      const scoresOnly = column.map((row) => row.score);
      const max = Math.max(...scoresOnly, 0);
      const min = version === 1 ? Math.min(...scoresOnly, 0) : Math.min(...scoresOnly);
      const avg = mean(scoresOnly);
      const sd = sampleStdDev(scoresOnly);

      for (const row of column) {
        let points = 0;
        if (method === 'sum_of_placements' || method === 'average_placement') {
          // Negate so higher seedingScore is better.
          points = -(placements[row.id] ?? (ids.length));
        } else if (method === 'percent_max') {
          points = max > 0 ? row.score / max : 0;
        } else if (method === 'percent_difference') {
          points = max === min ? 0 : (row.score - min) / (max - min);
        } else if (method === 'z_sum' || method === 'z_percentile') {
          const z = sd > 0 ? (row.score - avg) / sd : 0;
          points = method === 'z_percentile' ? standardNormalCdf(z) : z;
        } else if (method === 'zipf') {
          const placement = placements[row.id] ?? ids.length;
          points = 1 / (placement + 1.4 * m - 1);
        }
        totals.set(row.id, (totals.get(row.id) ?? 0) + points * weight);
      }
    }

    if (method === 'average_placement' && m > 0) {
      for (const id of ids) {
        totals.set(id, (totals.get(id) ?? 0) / m);
      }
    }
  }

  return ids.map((id) => ({
    id,
    seedingScore: totals.get(id) ?? 0,
    averageScore: averages.get(id) ?? 0,
  }));
}

/** Suggest a seeding method from ranking metric (editable override). */
export function defaultSeedingMethodForRankingMetric(metric: string | undefined): SeedingMethod {
  const key = String(metric ?? '').toLowerCase();
  if (key === 'score_v2' || key === 'scorev2') return 'percent_max';
  if (key === 'accuracy' || key === 'combo') return 'sum_of_placements';
  return 'cumulative_score';
}
