/** Lowest and highest rank the directory filter covers; a full span filters nothing. */
export const RANK_FILTER_MIN = 1;
export const RANK_FILTER_MAX = 1_000_000;

/**
 * Reads the `rank` filter: a single rank (`5000`) or a span (`1000-50000`).
 * Returns `null` when there is nothing to filter by.
 */
export function parseRankFilter(value: string | null | undefined): { from: number; to: number } | null {
  const match = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(value ?? '');
  if (!match) return null;
  const first = Number(match[1]);
  const second = match[2] === undefined ? first : Number(match[2]);
  return { from: Math.min(first, second), to: Math.max(first, second) };
}

/** True when the edition accepts at least one rank of the filtered span. Open ends accept all. */
export function rankFilterMatches(value: string | null | undefined, min: number | null, max: number | null): boolean {
  const span = parseRankFilter(value);
  if (!span) return true;
  // The top of the slider means "and above".
  const to = span.to >= RANK_FILTER_MAX ? Number.POSITIVE_INFINITY : span.to;
  if (min !== null && to < min) return false;
  return max === null || span.from <= max;
}
