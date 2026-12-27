import { resolveLocale, t } from "@osutourney/i18n"
import { formatIfIsoDate } from "./format-date"

function pageLocale() {
  return resolveLocale(typeof document === "undefined" ? undefined : document.documentElement.lang)
}

/** "Discord server" for `guild_id` / `guildId`; the key itself when the catalog has no name for it. */
export function fieldLabel(key: string): string {
  const id = `dashboard:record.fields.${key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase()}`
  const label = t(pageLocale(), id)
  return label === id || label === id.replace("dashboard:", "") ? key : label
}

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
  if (typeof value === "boolean") return t(pageLocale(), value ? "dashboard:common.yes" : "dashboard:common.no")
  if (typeof value === "string") return formatIfIsoDate(value)
  if (typeof value === "number") return String(value)
  if (Array.isArray(value)) {
    return value.length ? t(pageLocale(), "dashboard:record.items", { count: value.length }) : "—"
  }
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