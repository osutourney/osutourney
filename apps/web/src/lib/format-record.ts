import { formatIfIsoDate } from "./format-date"

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

export function asRecordArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (row): row is Record<string, unknown> =>
      row != null && typeof row === "object" && !Array.isArray(row),
  )
}

export function formatCell(value: unknown): string {
  if (value == null || value === "") return "—"
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (typeof value === "string") return formatIfIsoDate(value)
  if (typeof value === "number") return String(value)
  if (Array.isArray(value)) return value.length ? `${value.length} items` : "—"
  if (typeof value === "object") {
    const keys = Object.keys(value as object)
    return keys.length ? `{${keys.slice(0, 4).join(", ")}${keys.length > 4 ? ", …" : ""}}` : "—"
  }
  return String(value)
}

export function pickScalarFields(
  record: Record<string, unknown>,
  options?: { include?: string[]; exclude?: string[] },
): Array<{ key: string; value: string }> {
  const exclude = new Set(options?.exclude ?? [])
  const include = options?.include
  const entries = include
    ? include.map((key) => [key, record[key]] as const)
    : Object.entries(record)

  return entries
    .filter(([key]) => !exclude.has(key))
    .filter(([, value]) => {
      if (value == null) return true
      if (typeof value === "object") return false
      return true
    })
    .map(([key, value]) => ({ key, value: formatCell(value) }))
}