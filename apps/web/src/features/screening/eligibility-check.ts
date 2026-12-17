export type EligibilityCheckResult = {
  ok: boolean
  reasons: string[]
  onFail: string
}

export type EditionEligibilityRules = {
  minRank?: number | null
  maxRank?: number | null
  countries?: unknown
}

export type PlayerEligibilitySubject = {
  rank?: number | null
  country?: string | null
  status?: string | null
}

/**
 * Lightweight eligibility check against edition rank bounds and country allow-list.
 * Used by the screening queue UI before approve / reject decisions.
 */
export function checkPlayerAgainstEdition(
  edition: EditionEligibilityRules,
  player: PlayerEligibilitySubject,
): EligibilityCheckResult {
  const reasons: string[] = []
  const rank = typeof player.rank === "number" ? player.rank : null
  const minRank = typeof edition.minRank === "number" ? edition.minRank : null
  const maxRank = typeof edition.maxRank === "number" ? edition.maxRank : null

  if (rank == null && (minRank != null || maxRank != null)) {
    reasons.push("rank_missing")
  }
  // osu! rank: lower number = better. minRank is the worst (highest) allowed rank.
  if (rank != null && minRank != null && rank > minRank) reasons.push("rank_too_low")
  if (rank != null && maxRank != null && rank < maxRank) reasons.push("rank_too_high")

  const allowed = Array.isArray(edition.countries)
    ? edition.countries.map((c) => String(c).toUpperCase()).filter(Boolean)
    : []
  if (allowed.length > 0) {
    const country = (player.country ?? "").toUpperCase()
    if (!country) reasons.push("country_missing")
    else if (!allowed.includes(country)) reasons.push("country_not_allowed")
  }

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
    "pp_too_high",
  ])
  return known.has(reason) ? `dashboard:screenings.reason.${reason}` : "dashboard:screenings.reason.unknown"
}
