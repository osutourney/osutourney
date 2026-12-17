import { LIST_PAGE_DEFAULT, pageCount } from "@osutourney/contracts"

export type PageMeta = {
  page: number
  limit: number
  total: number
  pages: number
  facets?: Record<string, unknown>
  [key: string]: unknown
}

export type PagedList<T> = {
  items: T[]
  meta: PageMeta
}

export const DEFAULT_LIST_LIMIT = LIST_PAGE_DEFAULT

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

/** Accept a paged envelope. A bare array is treated as a single full page. */
export function asPagedList<T>(
  raw: unknown,
  fallbackLimit = DEFAULT_LIST_LIMIT,
): PagedList<T> {
  if (Array.isArray(raw)) {
    return {
      items: raw as T[],
      meta: {
        page: 1,
        limit: raw.length || fallbackLimit,
        total: raw.length,
        pages: 1,
      },
    }
  }
  const record = asRecord(raw)
  const items = Array.isArray(record?.items) ? (record.items as T[]) : []
  const meta = asRecord(record?.meta) ?? {}
  const limit = Number(meta.limit) || fallbackLimit
  const total = Number(meta.total)
  const pages = Number(meta.pages)
  return {
    items,
    meta: {
      ...meta,
      page: Number(meta.page) || 1,
      limit,
      total: Number.isFinite(total) ? total : items.length,
      pages: Number.isFinite(pages) && pages > 0 ? pages : 1,
    },
  }
}

/** Window a list that is already filtered in the client. */
export function slicePaged<T>(rows: readonly T[], page: number, limit: number): PagedList<T> {
  const safeLimit = Math.max(1, limit)
  const total = rows.length
  const pages = pageCount(total, safeLimit)
  const safePage = Math.min(Math.max(page, 1), pages)
  const start = (safePage - 1) * safeLimit
  return {
    items: rows.slice(start, start + safeLimit) as T[],
    meta: { page: safePage, limit: safeLimit, total, pages },
  }
}

export function pageRange(page: number, limit: number, total: number, shown: number) {
  if (total <= 0 || shown <= 0) return { from: 0, to: 0 }
  const from = (page - 1) * limit + 1
  return { from, to: from + shown - 1 }
}

export function withPageParams(
  params: Record<string, string | undefined>,
  page: number,
  limit: number,
): Record<string, string> {
  const next: Record<string, string> = {}
  for (const [key, value] of Object.entries(params)) {
    if (value) next[key] = value
  }
  next.page = String(page)
  next.limit = String(limit)
  return next
}

export function queryString(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value) qs.set(key, value)
  }
  const text = qs.toString()
  return text ? `?${text}` : ""
}
