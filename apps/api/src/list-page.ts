import {
  listPageQuerySchema,
  matchesQuery,
  paginateRows,
  wantsListPage,
  type Paged,
} from '@osutourney/contracts/pagination';

type Row = Record<string, unknown>;

function queryRecord(query: unknown): Record<string, string> {
  if (!query || typeof query !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(query as Record<string, unknown>)) {
    if (value == null) continue;
    out[key] = String(value);
  }
  return out;
}

/** Unpaged callers keep the historical array. A `page` query returns one window. */
export function respondList<T>(
  rows: readonly T[],
  query: unknown,
  options: {
    keys?: readonly string[];
    filter?: (row: T, query: Record<string, string>) => boolean;
    facets?: (rows: readonly T[]) => Record<string, unknown>;
    extraMeta?: Record<string, unknown>;
  } = {},
): T[] | Paged<T> {
  const record = queryRecord(query);
  if (!wantsListPage(record)) return [...rows];

  const page = listPageQuerySchema.parse(record);
  const filtered = rows.filter((row) => {
    if (options.filter && !options.filter(row, record)) return false;
    if (!page.q || !options.keys?.length) return true;
    return matchesQuery(row as Row, page.q, options.keys);
  });
  const facets = options.facets?.(rows);
  return paginateRows(filtered, page.page, page.limit, {
    ...(facets ? { facets } : {}),
    ...options.extraMeta,
  });
}

export function uniqueValues(rows: readonly Row[], key: string): string[] {
  const values = new Set<string>();
  for (const row of rows) {
    const value = row[key];
    if (value == null || value === '') continue;
    values.add(String(value));
  }
  return [...values].sort((a, b) => a.localeCompare(b));
}
