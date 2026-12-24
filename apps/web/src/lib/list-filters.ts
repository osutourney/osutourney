/** Filter value for "no division". */
export const UNASSIGNED = "__none__"

/** Filter value for "no team". */
export const FREE_AGENT = "__free_agent__"

/** Filter value for "no tier" (the one the API expects). */
export const NO_TIER = "__no_tier__"

type Row = Record<string, unknown>

/** Case-insensitive match of `needle` against the given haystack fields. */
export function filterByText<T extends Row>(
  rows: T[],
  needle: string,
  fields: (row: T) => unknown[],
): T[] {
  const q = needle.trim().toLowerCase()
  if (!q) return rows
  return rows.filter((row) =>
    fields(row)
      .filter((value) => value != null)
      .map((value) => String(value).toLowerCase())
      .join(" ")
      .includes(q),
  )
}

/** Keeps rows in one division, or without any when the filter is `UNASSIGNED`. */
export function filterByDivision<T extends Row>(
  rows: T[],
  division: string,
  divisionOf: (row: T) => string | null,
): T[] {
  if (!division) return rows
  if (division === UNASSIGNED) return rows.filter((row) => divisionOf(row) === null)
  return rows.filter((row) => divisionOf(row) === division)
}

/** Sorted distinct non-empty values, for building filter options. */
export function optionValues<T extends Row>(rows: T[], pick: (row: T) => string): string[] {
  return [...new Set(rows.map(pick).filter((value) => value.trim() !== ""))].sort((a, b) =>
    a.localeCompare(b),
  )
}

/** Options the API found in the whole list; without them, those of the rows at hand. */
export function facetValues<T extends Row>(facet: unknown, rows: T[], pick: (row: T) => string): string[] {
  return Array.isArray(facet) ? facet.map(String) : optionValues(rows, pick)
}
