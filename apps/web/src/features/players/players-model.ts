

export type Row = Record<string, unknown>

export const FILTER_KEYS = ["q", "division", "team", "tier", "status"] as const

export const JOB_ENDED = new Set(["completed", "failed"])

export function divisionIdOf(row: Row): string | null {
  const id = row.division_id ?? row.divisionId
  return id == null ? null : String(id)
}

export function teamIdOf(row: Row): string | null {
  const id = row.team_id ?? row.teamId
  return id == null ? null : String(id)
}

export function formatNumber(value: unknown, lng: string): string {
  return typeof value === "number" ? value.toLocaleString(lng, { maximumFractionDigits: 2 }) : "—"
}
