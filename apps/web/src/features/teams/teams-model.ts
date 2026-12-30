import { isApiError } from "@osutourney/api-client"

export type Row = Record<string, unknown>

export const FILTER_KEYS = ["q", "division", "status"] as const

export function divisionIdOf(row: Row): string | null {
  const id = row.division_id ?? row.divisionId
  return id == null ? null : String(id)
}

/** The roster, or the tier of the player in it, is at its maximum. */
export function fullCode(error: unknown): "TEAM_FULL" | "TIER_FULL" | null {
  const code = isApiError(error) ? (error.body as { code?: string } | null)?.code : null
  return code === "TEAM_FULL" || code === "TIER_FULL" ? code : null
}

export function teamIdOf(row: Row): string | null {
  const id = row.team_id ?? row.teamId
  return id == null ? null : String(id)
}
