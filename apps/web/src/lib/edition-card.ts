import type { EditionRow } from "./edition-filters"
import { formatDate } from "./format-date"

const GAMEMODE_LABELS: Record<string, string> = {
  osu: "osu!",
  taiko: "taiko",
  fruits: "catch",
  mania: "mania",
}

function compactRank(value: number): string {
  return value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)
}

/** "100k-999k", "100k+", "up to 999k" or null when the edition has no rank limit. */
export function rankRangeLabel(row: EditionRow): string | null {
  const min = typeof row.minRank === "number" ? row.minRank : null
  const max = typeof row.maxRank === "number" ? row.maxRank : null
  if (min !== null && max !== null) return `${compactRank(min)}-${compactRank(max)}`
  if (min !== null) return `${compactRank(min)}+`
  if (max !== null) return `≤${compactRank(max)}`
  return null
}

function dateLabel(value: unknown, locale: string): string | null {
  if (typeof value !== "string" || !value) return null
  if (Number.isNaN(new Date(value).getTime())) return null
  return formatDate(value, { locale })
}

/** Dates as "Feb 2, 2027 - Feb 27, 2027"; one side only when the other is missing. */
export function editionDatesLabel(row: EditionRow, locale: string): string | null {
  const from = dateLabel(row.startsAt, locale)
  const to = dateLabel(row.endsAt, locale)
  if (from && to) return `${from} - ${to}`
  return from ?? to
}

/** Short facts for an edition card: game mode, team format and rank range. */
export function editionFactChips(row: EditionRow): string[] {
  const chips: string[] = []
  const mode = typeof row.gamemode === "string" ? row.gamemode : ""
  if (mode) chips.push(GAMEMODE_LABELS[mode] ?? mode)
  const size = typeof row.teamSize === "number" ? row.teamSize : null
  if (size) chips.push(`${size}v${size}`)
  const rank = rankRangeLabel(row)
  if (rank) chips.push(rank)
  return chips
}

export type EditionHostView = { name: string; avatar?: string; role?: string }

/** Hosts the API attaches to each edition row (`hosts: [{ name, avatar, role }]`). */
export function editionHosts(row: { hosts?: unknown }): EditionHostView[] {
  if (!Array.isArray(row.hosts)) return []
  const out: EditionHostView[] = []
  for (const entry of row.hosts) {
    if (!entry || typeof entry !== "object") continue
    const host = entry as Record<string, unknown>
    if (typeof host.name !== "string" || !host.name) continue
    out.push({
      name: host.name,
      avatar: typeof host.avatar === "string" && host.avatar ? host.avatar : undefined,
      role: typeof host.role === "string" ? host.role : undefined,
    })
  }
  return out
}
