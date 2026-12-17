import { formatDateTime } from "@/lib/format-date"
import { asRecordArray } from "@/lib/format-record"

/** Normalize list / `{ items }` / map-of-arrays API payloads into row records. */
export function normalizeOpsRows(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) return asRecordArray(raw)
  if (!raw || typeof raw !== "object") return []
  const record = raw as Record<string, unknown>
  if (Array.isArray(record.items)) return asRecordArray(record.items)
  if (Array.isArray(record.rows)) return asRecordArray(record.rows)
  return []
}

export function filterOpsRows(
  rows: Record<string, unknown>[],
  q: string,
  keys: string[],
): Record<string, unknown>[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return rows
  return rows.filter((row) =>
    keys.some((key) => {
      const value = row[key]
      if (value == null) return false
      return String(value).toLowerCase().includes(needle)
    }),
  )
}

export function filterByExact(
  rows: Record<string, unknown>[],
  key: string,
  value: string | null | undefined,
): Record<string, unknown>[] {
  if (!value || value === "all") return rows
  return rows.filter((row) => String(row[key] ?? "").toLowerCase() === value.toLowerCase())
}

export function formatOpsDate(value: unknown): string {
  return formatDateTime(value as string | number | Date | null | undefined)
}

export function pickNested(
  row: Record<string, unknown>,
  path: string,
): unknown {
  const parts = path.split(".")
  let cur: unknown = row
  for (const part of parts) {
    if (cur == null || typeof cur !== "object") return undefined
    cur = (cur as Record<string, unknown>)[part]
  }
  return cur
}

/** Turn API enum-ish values into readable select labels (`in_progress` → `In progress`). */
export function humanizeOptionLabel(value: string): string {
  const cleaned = value.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim()
  if (!cleaned) return value
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}

export function uniqueStatusOptions(
  rows: Record<string, unknown>[],
  key = "status",
): Array<{ value: string; label: string }> {
  const set = new Set<string>()
  for (const row of rows) {
    const v = row[key]
    if (v != null && String(v).trim()) set.add(String(v))
  }
  return [...set].sort().map((value) => ({ value, label: humanizeOptionLabel(value) }))
}
