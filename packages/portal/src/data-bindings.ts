/** Safe field / token helpers for portal collections (no HTML, closed paths). */

export type PortalDataItem = {
  id: string
  [key: string]: unknown
}

const TOKEN_RE = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g

export function readPortalPath(item: PortalDataItem | null | undefined, path: string): unknown {
  if (!item || !path) return undefined
  const parts = path.split(".").filter(Boolean)
  let current: unknown = item
  for (const part of parts) {
    if (current == null || typeof current !== "object") return undefined
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

export function formatPortalFieldValue(
  value: unknown,
  variant: string,
  fallback = "",
): string {
  if (value == null || value === "") return fallback
  if (variant === "datetime") {
    const date = value instanceof Date ? value : new Date(String(value))
    if (Number.isNaN(date.getTime())) return fallback || String(value)
    return date.toLocaleString()
  }
  if (variant === "score") {
    const n = Number(value)
    return Number.isFinite(n) ? String(n) : fallback || "–"
  }
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  return String(value)
}

/** Replace `{{path}}` tokens using the current collection item. */
export function applyPortalTokens(
  template: string,
  item: PortalDataItem | null | undefined,
): string {
  if (!template || !item) return template
  return template.replace(TOKEN_RE, (_match, path: string) => {
    const value = readPortalPath(item, path)
    if (value == null || value === "") return ""
    return String(value)
  })
}

export type PortalCollectionQuery = {
  source: string
  limit?: number
  division_id?: string | number
  filter?: {
    status?: string
    role?: string
    round_id?: string | number
    liveOnly?: boolean
  }
  sort?: string
  live?: boolean
}

function compareOptionalString(a: unknown, b: unknown): number {
  return String(a ?? "").localeCompare(String(b ?? ""), undefined, { sensitivity: "base" })
}

function compareOptionalTime(a: unknown, b: unknown): number {
  const ta = a ? new Date(String(a)).getTime() : Number.NaN
  const tb = b ? new Date(String(b)).getTime() : Number.NaN
  if (!Number.isFinite(ta) && !Number.isFinite(tb)) return 0
  if (!Number.isFinite(ta)) return 1
  if (!Number.isFinite(tb)) return -1
  return ta - tb
}

/** Client-side filter/sort/limit for curated portal rows. */
export function selectPortalCollectionItems(
  all: PortalDataItem[],
  query: PortalCollectionQuery,
): PortalDataItem[] {
  let rows = all.slice()
  const divisionId =
    query.division_id != null && query.division_id !== ""
      ? String(query.division_id)
      : null
  if (divisionId) {
    rows = rows.filter(
      (row) => !row.division_id || String(row.division_id) === divisionId,
    )
  }
  const status = query.filter?.status?.trim()
  if (status) {
    rows = rows.filter((row) => String(row.status ?? "") === status)
  }
  const role = query.filter?.role?.trim()
  if (role) {
    rows = rows.filter((row) => {
      const value = row.role
      if (Array.isArray(value)) return value.map(String).includes(role)
      return String(value ?? "").toLowerCase() === role.toLowerCase()
    })
  }
  const roundId =
    query.filter?.round_id != null && query.filter.round_id !== ""
      ? String(query.filter.round_id)
      : null
  if (roundId) {
    rows = rows.filter((row) => String(row.round_id ?? "") === roundId)
  }
  if (query.source === "matches_live" || query.filter?.liveOnly || query.live) {
    rows = rows.filter((row) => row.live === true || row.status === "live" || row.phase === "live")
  }

  switch (query.sort) {
    case "name":
      rows.sort((a, b) => compareOptionalString(a.label ?? a.name, b.label ?? b.name))
      break
    case "name_desc":
      rows.sort((a, b) => compareOptionalString(b.label ?? b.name, a.label ?? a.name))
      break
    case "scheduled_at":
      rows.sort((a, b) => compareOptionalTime(a.scheduledAt ?? a.startsAt ?? a.when, b.scheduledAt ?? b.startsAt ?? b.when))
      break
    case "scheduled_at_desc":
      rows.sort((a, b) => compareOptionalTime(b.scheduledAt ?? b.startsAt ?? b.when, a.scheduledAt ?? a.startsAt ?? a.when))
      break
    case "desc":
      rows.reverse()
      break
    default:
      break
  }

  const limit = typeof query.limit === "number" && query.limit > 0 ? query.limit : undefined
  return limit ? rows.slice(0, limit) : rows
}

export function collectionNeedsLive(query: PortalCollectionQuery): boolean {
  return query.source === "matches_live" || query.live === true || query.filter?.liveOnly === true
}
