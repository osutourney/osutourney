import { eligibilityRank, readRosterRules } from '@osutourney/rules/roster-rules';

export type EligibilityCheckResult = {
  ok: boolean
  reasons: string[]
  onFail: string
}

export type EditionEligibilityRules = {
  minRank?: number | null
  maxRank?: number | null
  maxPerformance?: number | null
  maxPp?: number | null
  countries?: unknown
  /** Edition settings: with BWS the rank limits look at it, and tiers need every player in one. */
  settings?: unknown
}

export type PlayerEligibilitySubject = {
  rank?: number | null
  bws?: number | null
  tier?: string | null
  country?: string | null
  status?: string | null
  pp?: number | null
  performance?: number | null
  profile?: unknown
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function playerPp(player: PlayerEligibilitySubject): number | null {
  if (typeof player.pp === "number" && Number.isFinite(player.pp)) return player.pp
  if (typeof player.performance === "number" && Number.isFinite(player.performance)) {
    return player.performance
  }
  const profile = asRecord(player.profile)
  const raw = profile.pp ?? profile.performance
  const n = typeof raw === "number" ? raw : Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/**
 * Lightweight eligibility check against edition rules.
 * Empty/null fields are open (no limit). osu! rank: lower number = better.
 */
export function checkPlayerAgainstEdition(
  edition: EditionEligibilityRules,
  player: PlayerEligibilitySubject,
): EligibilityCheckResult {
  const reasons: string[] = []
  const rules = readRosterRules(edition.settings)
  const rank = eligibilityRank(rules, player)
  const minRank = typeof edition.minRank === "number" ? edition.minRank : null
  const maxRank = typeof edition.maxRank === "number" ? edition.maxRank : null

  if (rank == null && (minRank != null || maxRank != null)) {
    reasons.push("rank_missing")
  }
  // osu! rank: lower number = better. minRank is the best allowed rank, maxRank the worst.
  if (rank != null && minRank != null && rank < minRank) reasons.push("rank_too_high")
  if (rank != null && maxRank != null && rank > maxRank) reasons.push("rank_too_low")

  const allowed = Array.isArray(edition.countries)
    ? edition.countries.map((c) => String(c).toUpperCase()).filter(Boolean)
    : []
  if (allowed.length > 0) {
    const country = (player.country ?? "").toUpperCase()
    if (!country) reasons.push("country_missing")
    else if (!allowed.includes(country)) reasons.push("country_not_allowed")
  }

  const maxPp =
    typeof edition.maxPerformance === "number"
      ? edition.maxPerformance
      : typeof edition.maxPp === "number"
        ? edition.maxPp
        : null
  if (maxPp != null) {
    const pp = playerPp(player)
    if (pp == null) reasons.push("pp_missing")
    else if (pp > maxPp) reasons.push("pp_too_high")
  }

  if (rules?.tiers.length && !player.tier) reasons.push("tier_missing")

  return {
    ok: reasons.length === 0,
    reasons,
    onFail: "mark_ineligible",
  }
}

export function reasonLabelKey(reason: string): string {
  const known = new Set([
    "rank_missing",
    "rank_too_low",
    "rank_too_high",
    "country_missing",
    "country_not_allowed",
    "pp_missing",
    "pp_too_high",
    "tier_missing",
  ])
  return known.has(reason) ? `dashboard:screenings.reason.${reason}` : "dashboard:screenings.reason.unknown"
}
