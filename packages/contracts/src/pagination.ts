import { z } from 'zod';

export const LIST_PAGE_DEFAULT = 20;
export const LIST_PAGE_MAX = 100;

/** Query/body paging. `page` is 1-based. */
export const listPageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(LIST_PAGE_MAX).default(LIST_PAGE_DEFAULT),
  q: z.string().trim().max(128).optional().default(''),
});
export type ListPageQuery = z.infer<typeof listPageQuerySchema>;

export type PageMeta = {
  page: number;
  limit: number;
  total: number;
  pages: number;
};

export type Paged<T> = {
  items: T[];
  meta: PageMeta & Record<string, unknown>;
};

export function pageCount(total: number, limit: number): number {
  if (total <= 0) return 1;
  return Math.max(1, Math.ceil(total / limit));
}

/** Slice an already filtered collection. Clamps the page into range. */
export function paginateRows<T>(
  rows: readonly T[],
  page: number,
  limit: number,
  extraMeta: Record<string, unknown> = {},
): Paged<T> {
  const safeLimit = Math.min(Math.max(limit, 1), LIST_PAGE_MAX);
  const total = rows.length;
  const pages = pageCount(total, safeLimit);
  const safePage = Math.min(Math.max(page, 1), pages);
  const start = (safePage - 1) * safeLimit;
  return {
    items: rows.slice(start, start + safeLimit),
    meta: {
      page: safePage,
      limit: safeLimit,
      total,
      pages,
      ...extraMeta,
    },
  };
}

export function wantsListPage(query: Record<string, unknown> | null | undefined): boolean {
  if (!query) return false;
  const page = query.page;
  return page != null && String(page).trim() !== '';
}

export function rowText(row: Record<string, unknown>, keys: readonly string[]): string {
  return keys
    .map((key) => {
      const value = row[key];
      if (value == null) return '';
      if (Array.isArray(value)) return value.map(String).join(' ');
      return String(value);
    })
    .join(' ')
    .toLowerCase();
}

export function matchesQuery(row: Record<string, unknown>, q: string, keys: readonly string[]): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return rowText(row, keys).includes(needle);
}

/** Ops job-run listing: lenient on bad numbers (falls back to defaults), capped at 500 rows. */
export const jobRunsQuerySchema = z.object({
  status: z.string().trim().min(1).optional().catch(undefined),
  jobName: z.string().trim().min(1).optional().catch(undefined),
  q: z.string().trim().max(128).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
  limit: z.coerce.number().int().min(1).max(500).default(100).catch(100),
});
export type JobRunsQuery = z.infer<typeof jobRunsQuerySchema>;
