/**
 * Match rules of a round either inherit the edition defaults (keys absent from
 * the round settings) or customize them (keys present).
 */
export const ROUND_RULE_KEYS = [
  "playersPerSide",
  "lineupMode",
  "qualPoolRuns",
  "poolAttempts",
  "teamsPerLobby",
  "requireFullRosterPerGame",
  "scoringMode",
  "seedingMethod",
  "draft",
  "timers",
  "mp",
  "warmups",
  "rollOutcome",
  "broadcast",
] as const

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export function hasRoundRuleOverrides(settings: unknown): boolean {
  const record = recordOf(settings)
  return ROUND_RULE_KEYS.some((key) => record[key] !== undefined)
}

/** Round settings with every match rule override removed (Inherit). */
export function withoutRoundRules(settings: unknown): Record<string, unknown> {
  const rest = { ...recordOf(settings) }
  for (const key of ROUND_RULE_KEYS) delete rest[key]
  return rest
}
