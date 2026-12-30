import type { RemoteMatch, RemotePlayer, RemoteTeam } from "../../lib/remote-api"

export const UNASSIGNED = "__unassigned__"
export const UNSCHEDULED = "__unscheduled__"

export function idOf(row: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    if (row[key] != null && String(row[key]).trim() !== "") return String(row[key])
  }
  return null
}

export function scoreOf(match: RemoteMatch): string {
  const result = (match.result ?? {}) as Record<string, unknown>
  const home = result.home_score ?? result.homeScore
  const away = result.away_score ?? result.awayScore
  return home == null || away == null ? "—" : `${String(home)} – ${String(away)}`
}

export function humanizeOption(value: string): string {
  return value.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

function teamLogoOf(team: RemoteTeam | undefined): string | null {
  if (!team) return null
  const raw = team.logo_url ?? team.logoUrl ?? team.icon ?? team.logo
  return typeof raw === "string" && raw.trim() ? raw.trim() : null
}

function countryOf(row: Record<string, unknown> | undefined): string | null {
  if (!row) return null
  for (const key of ["countryCode", "country_code", "country", "osuCountryCode"]) {
    const value = row[key]
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return null
}

function playerAvatarOf(player: RemotePlayer | undefined): string | null {
  if (!player) return null
  const nested = player.user?.avatarUrl
  if (typeof nested === "string" && nested.trim()) return nested.trim()
  const osuId = player.osuId ?? player.osu_id ?? player.user?.osuId
  if (osuId != null && String(osuId).trim()) return `https://a.ppy.sh/${String(osuId)}`
  return null
}

function sortRoster(players: RemotePlayer[]): RemotePlayer[] {
  return [...players].sort((a, b) => {
    const reserve = Number(Boolean(a.isReserve)) - Number(Boolean(b.isReserve))
    if (reserve !== 0) return reserve
    const rankA = typeof a.rank === "number" ? a.rank : Number.POSITIVE_INFINITY
    const rankB = typeof b.rank === "number" ? b.rank : Number.POSITIVE_INFINITY
    return rankA - rankB
  })
}

/** Rosters by team id: starters first, then by rank. */
export function rostersByTeam(players: RemotePlayer[]): Map<string, RemotePlayer[]> {
  const map = new Map<string, RemotePlayer[]>()
  for (const player of players) {
    const teamId = idOf(player as Record<string, unknown>, "team_id", "teamId")
    if (!teamId) continue
    const list = map.get(teamId) ?? []
    list.push(player)
    map.set(teamId, list)
  }
  for (const [teamId, roster] of map) {
    map.set(teamId, sortRoster(roster))
  }
  return map
}

export type SideMark = {
  name: string
  logo: string | null
  country: string | null
  muted: boolean
}

/** Name, logo and flag of one side; the first player fills in what the team lacks. */
export function sideMark(
  teamId: string | null,
  teamsById: Map<string, RemoteTeam>,
  playersByTeam: Map<string, RemotePlayer[]>,
): SideMark {
  if (!teamId) {
    return { name: "TBD", logo: null, country: null, muted: true }
  }
  const team = teamsById.get(teamId)
  const lead = (playersByTeam.get(teamId) ?? [])[0]
  return {
    name: team?.name ?? teamId,
    logo: teamLogoOf(team) ?? playerAvatarOf(lead),
    country: countryOf(team as Record<string, unknown> | undefined) ?? countryOf(lead as Record<string, unknown> | undefined),
    muted: !team,
  }
}

/** Groups by calendar day, earliest first and unscheduled last. */
export function groupMatchesByDate(matches: RemoteMatch[]) {
  const groups = new Map<string, { key: string; date: Date | null; rows: RemoteMatch[] }>()
  for (const match of matches) {
    const raw = idOf(match, "scheduledAt", "scheduled_at")
    const parsed = raw ? new Date(raw) : null
    const valid = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null
    const key = valid ? valid.toISOString().slice(0, 10) : UNSCHEDULED
    const existing = groups.get(key)
    if (existing) {
      existing.rows.push(match)
    } else {
      groups.set(key, { key, date: valid, rows: [match] })
    }
  }
  return [...groups.values()].sort((a, b) => {
    if (a.key === UNSCHEDULED) return 1
    if (b.key === UNSCHEDULED) return -1
    return a.key.localeCompare(b.key)
  })
}
