import type { EditionRow } from "./edition-filters"
import { formatDate } from "./format-date"

const GAMEMODE_LABELS: Record<string, string> = {
  osu: "osu!",
  taiko: "taiko",
  fruits: "catch",
  mania: "mania",
}

function compactRank(value: number): string {
  return value >= 1000 ? `#${Math.round(value / 1000)}K` : `#${value}`
}

/** "#100K - #999K", "#100K+", "≤ #999K" or null when the edition has no rank limit. */
export function rankRangeLabel(row: EditionRow): string | null {
  const min = typeof row.minRank === "number" ? row.minRank : null
  const max = typeof row.maxRank === "number" ? row.maxRank : null
  if (min !== null && max !== null) return `${compactRank(min)} - ${compactRank(max)}`
  if (min !== null) return `${compactRank(min)}+`
  if (max !== null) return `≤ ${compactRank(max)}`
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

export type CardStaffPerson = { name: string; avatar?: string; role?: string }
export type CardStaff = { people: CardStaffPerson[]; total: number }

/**
 * Staff the API attaches to edition / directory cards (`staff`, already ranked host → co-host → …,
 * and `staff_count` for the "+N"). Malformed entries are dropped.
 */
export function cardStaff(card: object): CardStaff {
  const row = card as { staff?: unknown; staff_count?: unknown }
  const people: CardStaffPerson[] = []
  for (const entry of Array.isArray(row.staff) ? row.staff : []) {
    if (!entry || typeof entry !== "object") continue
    const person = entry as Record<string, unknown>
    if (typeof person.name !== "string" || !person.name) continue
    people.push({
      name: person.name,
      avatar: typeof person.avatar === "string" && person.avatar ? person.avatar : undefined,
      role: typeof person.role === "string" ? person.role : undefined,
    })
  }
  const total = Number(row.staff_count)
  return { people, total: Number.isFinite(total) && total > people.length ? total : people.length }
}
