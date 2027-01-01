import { readMatchMeta } from '@osutourney/contracts/match-meta';
import { resolveBestOf } from '@osutourney/rules/referee-rules-facts';
import { labelOf } from "@/components/resource-list"
import {
  rowTeamIcon,
  rowUserAvatar,
  rowUserCountry,
  rowUserDisplayName,
  rowUserOsuId,
  rowUserRank,
} from "@/components/entity-row-fields"

export type PortalRow = Record<string, unknown>

export function asRows(value: unknown): PortalRow[] {
  if (Array.isArray(value)) return value as PortalRow[]
  if (value && typeof value === "object" && Array.isArray((value as { items?: unknown }).items)) {
    return (value as { items: PortalRow[] }).items
  }
  return []
}

export function idOf(value: unknown): string {
  return value == null || value === "" ? "" : String(value)
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase()
}

export function teamName(team: PortalRow | undefined, fallbackId?: string): string {
  if (team) return labelOf(team)
  return fallbackId ? `#${fallbackId}` : ""
}

export function teamLogo(team: PortalRow | undefined): string | null {
  return team ? rowTeamIcon(team) : null
}

export function indexById(rows: PortalRow[]): Map<string, PortalRow> {
  return new Map(rows.map((row) => [idOf(row.id), row]))
}

export function groupPlayersByTeam(players: PortalRow[]): Map<string, PortalRow[]> {
  const map = new Map<string, PortalRow[]>()
  for (const row of players) {
    const teamId = idOf(row.team_id)
    if (!teamId) continue
    const list = map.get(teamId) ?? []
    list.push(row)
    map.set(teamId, list)
  }
  return map
}

/** Active players first, then reserves; each ordered by rank when known. */
export function sortRoster(players: PortalRow[]): PortalRow[] {
  return [...players].sort((a, b) => {
    const reserve = Number(Boolean(a.isReserve)) - Number(Boolean(b.isReserve))
    if (reserve !== 0) return reserve
    const rankA = typeof a.rank === "number" ? a.rank : Number.POSITIVE_INFINITY
    const rankB = typeof b.rank === "number" ? b.rank : Number.POSITIVE_INFINITY
    return rankA - rankB
  })
}

export function playerName(row: PortalRow): string {
  return rowUserDisplayName(row)
}

export function playerAvatar(row: PortalRow): string | null {
  return rowUserAvatar(row)
}

export function playerCountry(row: PortalRow): string | null {
  return rowUserCountry(row)
}

export function playerOsuId(row: PortalRow): string | null {
  return rowUserOsuId(row)
}

export function playerRankLabel(row: PortalRow): string | null {
  const rank = rowUserRank(row)
  return rank ? `#${rank}` : null
}

export function matchTime(row: PortalRow): string | null {
  const raw = row.scheduledAt ?? row.startedAt ?? row.startsAt ?? row.startAt ?? row.time
  return raw ? String(raw) : null
}

export function matchTimestamp(row: PortalRow): number | null {
  const raw = matchTime(row)
  if (!raw) return null
  const value = Date.parse(raw)
  return Number.isNaN(value) ? null : value
}

const LIVE_STATUSES = new Set(["ongoing", "lobby_open", "live", "in_progress"])
const PLAYED_STATUSES = new Set(["completed", "finished", "cancelled", "canceled"])

export type MatchPhase = "live" | "upcoming" | "played"

export function matchPhase(row: PortalRow): MatchPhase {
  const status = String(row.status ?? "").toLowerCase()
  if (LIVE_STATUSES.has(status)) return "live"
  if (PLAYED_STATUSES.has(status) || row.winner_team_id != null || row.endedAt != null) {
    return "played"
  }
  return "upcoming"
}

export function matchScores(row: PortalRow): { home: number | null; away: number | null } {
  const result =
    row.result && typeof row.result === "object" ? (row.result as PortalRow) : {}
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const value = result[key] ?? row[key]
      if (typeof value === "number") return value
    }
    return null
  }
  return {
    home: pick("home_score", "homeScore"),
    away: pick("away_score", "awayScore"),
  }
}

/** Optional cascade context so Bo resolves round/edition when `matches.best_of` is null. */
export type MatchDisplayRulesContext = {
  roundSettings?: unknown
  editionSettings?: unknown
}

/** Public-facing stream / VOD / label facts from `matches.result` (and camelCase aliases). */
export function matchDisplayMeta(
  row: PortalRow,
  rules?: MatchDisplayRulesContext,
): {
  eventLabel: string | null
  streamUrl: string | null
  vodUrl: string | null
  /** Every recording, for a match cut in parts. */
  vodUrls: string[]
  bestOf: number | null
  hidden: boolean
} {
  const result =
    row.result && typeof row.result === "object" ? (row.result as PortalRow) : {}
  const text = (...keys: string[]) => {
    for (const key of keys) {
      const value = result[key] ?? row[key]
      if (typeof value === "string" && value.trim()) return value.trim()
    }
    return null
  }
  const url = (...keys: string[]) => {
    const value = text(...keys)
    return value && /^https?:\/\//i.test(value) ? value : null
  }
  const bestOfRaw = result.bestOf ?? result.best_of ?? row.bestOf ?? row.best_of
  const bestOf = resolveBestOf({
    matchBestOf: bestOfRaw,
    roundSettings: rules?.roundSettings,
    editionSettings: rules?.editionSettings,
  })
  return {
    eventLabel: text("eventLabel", "event_label"),
    streamUrl: url("streamUrl", "stream_url"),
    vodUrl: url("vodUrl", "vod_url"),
    vodUrls: readMatchMeta(result).vodUrls ?? [url("vodUrl", "vod_url")].filter((value) => value != null),
    bestOf,
    hidden: result.hidden === true || row.hidden === true,
  }
}

export function formatPortalDate(lng: string, iso: string, timeZone = "UTC"): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  try {
    return new Intl.DateTimeFormat(lng, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timeZone || "UTC",
    }).format(date)
  } catch {
    try {
      return new Intl.DateTimeFormat(lng, { dateStyle: "medium", timeStyle: "short" }).format(date)
    } catch {
      return date.toISOString()
    }
  }
}
