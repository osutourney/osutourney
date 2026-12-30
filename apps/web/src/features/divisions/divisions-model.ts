

export type Row = Record<string, unknown>

export const rowId = (row: Row) => String(row.id ?? "")

export function divisionKeyOf(row: Row): string {
  const id = row.division_id ?? row.divisionId
  return id == null || id === "" ? "" : String(id)
}

export function teamKeyOf(row: Row): string {
  const id = row.teamId ?? row.team_id
  return id == null || id === "" ? "" : String(id)
}

/** Count rows keyed by `division_id` / `divisionId` (empty = unassigned). */
export function countByDivision(rows: Row[]) {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const key = divisionKeyOf(row)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

/**
 * Players in a division: own `division_id`, or roster of a team already assigned
 * there (team assign does not cascade onto player rows).
 */
export function countPlayersByDivision(players: Row[], teams: Row[]) {
  const teamDivision = new Map<string, string>()
  for (const team of teams) {
    const key = divisionKeyOf(team)
    if (key) teamDivision.set(rowId(team), key)
  }
  const counts = new Map<string, number>()
  const bump = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1)
  for (const player of players) {
    const direct = divisionKeyOf(player)
    if (direct) {
      bump(direct)
      continue
    }
    const teamId = teamKeyOf(player)
    const viaTeam = teamId ? teamDivision.get(teamId) ?? "" : ""
    bump(viaTeam)
  }
  return counts
}
