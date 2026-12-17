export type GroupMatch = {
  home_team_id?: number | string | null
  away_team_id?: number | string | null
  winner_team_id?: number | string | null
  status?: string | null
}

export type StandingRow = {
  rank: number
  teamId: string
  played: number
  wins: number
  losses: number
  points: number
}

export type StandingsGroup = {
  /** "A", "B", ... in order of the lowest team id of each group. */
  name: string
  rows: StandingRow[]
}

const FINISHED = new Set(["finished", "completed", "done"])
export const WIN_POINTS = 3

const asId = (value: number | string | null | undefined): string | null =>
  value == null || value === "" ? null : String(value)

/** A match counts for the table once it has a winner or is marked finished. */
function isDecided(match: GroupMatch): boolean {
  return asId(match.winner_team_id) !== null || FINISHED.has(String(match.status ?? "").toLowerCase())
}

function groupName(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : String(index + 1)
}

/**
 * Standings per group for a group-stage round. A group is every set of teams
 * linked by a match against each other (round-robin pools); teams without a
 * match are not part of any group yet. Ranking: points, wins, then team id.
 */
export function computeGroupStandings(matches: GroupMatch[]): StandingsGroup[] {
  const parent = new Map<string, string>()
  const find = (id: string): string => {
    const up = parent.get(id) ?? id
    if (up === id) return id
    const root = find(up)
    parent.set(id, root)
    return root
  }
  const union = (a: string, b: string) => {
    parent.set(find(a), find(b))
  }

  const stats = new Map<string, Omit<StandingRow, "rank">>()
  const ensure = (id: string) => {
    if (!stats.has(id)) {
      stats.set(id, { teamId: id, played: 0, wins: 0, losses: 0, points: 0 })
      parent.set(id, id)
    }
    return stats.get(id)!
  }

  for (const match of matches) {
    const home = asId(match.home_team_id)
    const away = asId(match.away_team_id)
    if (!home || !away) continue
    const homeStats = ensure(home)
    const awayStats = ensure(away)
    union(home, away)
    if (!isDecided(match)) continue
    homeStats.played += 1
    awayStats.played += 1
    const winner = asId(match.winner_team_id)
    if (winner === home) {
      homeStats.wins += 1
      homeStats.points += WIN_POINTS
      awayStats.losses += 1
    } else if (winner === away) {
      awayStats.wins += 1
      awayStats.points += WIN_POINTS
      homeStats.losses += 1
    }
  }

  const byRoot = new Map<string, Omit<StandingRow, "rank">[]>()
  for (const row of stats.values()) {
    const root = find(row.teamId)
    byRoot.set(root, [...(byRoot.get(root) ?? []), row])
  }

  const lowestId = (rows: Omit<StandingRow, "rank">[]) =>
    Math.min(...rows.map((row) => Number(row.teamId)))

  return [...byRoot.values()]
    .sort((a, b) => lowestId(a) - lowestId(b))
    .map((rows, index) => ({
      name: groupName(index),
      rows: [...rows]
        .sort((a, b) => b.points - a.points || b.wins - a.wins || Number(a.teamId) - Number(b.teamId))
        .map((row, position) => ({ ...row, rank: position + 1 })),
    }))
}
