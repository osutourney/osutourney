import { DIVISION_ROUND_CODE_OPTIONS } from "@osutourney/contracts/round-templates"
import { isLosersRoundCode, roundCodeLabel, type RoundCode } from "@/features/competition/round-options"

export type Row = Record<string, unknown>

export const FILTER_KEYS = ["q", "division", "status"] as const

export const STAGE_ORDER = new Map<string, number>(
  DIVISION_ROUND_CODE_OPTIONS.map((code, index) => [code, index]),
)

export function divisionIdOf(row: Row): string | null {
  const id = row.division_id ?? row.divisionId
  return id == null ? null : String(id)
}

export function settingsOf(row: Row): Record<string, unknown> {
  return (row.settings ?? {}) as Record<string, unknown>
}

export function statusOf(row: Row): string {
  return String(row.status ?? settingsOf(row).status ?? "pending")
}

export function poolForRound(
  row: Row,
  poolsById: Map<string, Row>,
  poolsByRoundId: Map<string, Row>,
): Row | null {
  const settings = settingsOf(row)
  const boundId = settings.mappool_id ?? settings.mappoolId
  if (boundId != null && boundId !== "") {
    const bound = poolsById.get(String(boundId))
    if (bound) return bound
  }
  return poolsByRoundId.get(String(row.id)) ?? null
}

export function stageSortKey(row: Row): number {
  const settings = settingsOf(row)
  const code = typeof settings.code === "string" ? settings.code : ""
  const known = STAGE_ORDER.get(code)
  if (known != null) return known
  // Losers rounds come after the main winner-side stages, ordered by lrN index.
  const side = String(settings.side ?? "")
  if (side === "losers" || side === "loser" || isLosersRoundCode(code)) {
    const match = /^lr(\d+)$/i.exec(code)
    const index = match ? Number(match[1]) : 0
    return STAGE_ORDER.size + 1 + (Number.isFinite(index) ? index : 0)
  }
  return STAGE_ORDER.size
}

export function roundCodeCaption(code: unknown): string | undefined {
  if (typeof code !== "string" || !code) return undefined
  if (isLosersRoundCode(code)) return code.toUpperCase()
  try {
    return roundCodeLabel(code as RoundCode)
  } catch {
    return code
  }
}
