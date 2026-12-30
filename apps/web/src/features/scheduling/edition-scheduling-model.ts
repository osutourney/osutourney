

export type Row = Record<string, unknown>

export const FILTER_KEYS = ["q", "status", "team"] as const

export function teamIdOf(row: Row): string | null {
  const id = row.team_id ?? row.teamId
  return id == null ? null : String(id)
}
