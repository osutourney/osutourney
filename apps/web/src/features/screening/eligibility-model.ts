

export function numberOrNull(value: string): number | null {
  if (!value.trim()) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function countriesFromStored(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((c) => c.toUpperCase()).filter(Boolean)
  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim().toUpperCase())
      .filter(Boolean)
  }
  return []
}

export function localEvaluate(rules: Record<string, unknown>, profile: Record<string, unknown>) {
  const reasons: string[] = []
  let eligible = true
  const rank = profile.rank == null ? null : Number(profile.rank)
  const minRank = rules.minRank == null ? null : Number(rules.minRank)
  const maxRank = rules.maxRank == null ? null : Number(rules.maxRank)
  // osu! rank: lower number = better. Empty bounds = open (no limit).
  if (minRank != null || maxRank != null) {
    if (rank == null || !Number.isFinite(rank)) {
      eligible = false
      reasons.push("rank is required")
    } else if (
      (minRank != null && Number.isFinite(minRank) && rank > minRank)
      || (maxRank != null && Number.isFinite(maxRank) && rank < maxRank)
    ) {
      eligible = false
      reasons.push(`rank ${rank} outside range`)
    } else {
      reasons.push(`rank ${rank} fits`)
    }
  }
  const maxPp = rules.maxPerformance == null && rules.maxPp == null
    ? null
    : Number(rules.maxPerformance ?? rules.maxPp)
  if (maxPp != null && Number.isFinite(maxPp)) {
    const pp = profile.pp == null && profile.performance == null
      ? null
      : Number(profile.pp ?? profile.performance)
    if (pp == null || !Number.isFinite(pp)) {
      eligible = false
      reasons.push("pp is required")
    } else if (pp > maxPp) {
      eligible = false
      reasons.push(`pp ${pp} above max`)
    } else {
      reasons.push(`pp ${pp} fits`)
    }
  }
  const countries = Array.isArray(rules.countries)
    ? rules.countries.map(String).map((c) => c.toUpperCase()).filter(Boolean)
    : []
  if (countries.length > 0) {
    const country = String(profile.country ?? profile.countryCode ?? "").toUpperCase()
    if (!country) {
      eligible = false
      reasons.push("country is required")
    } else if (!countries.includes(country)) {
      eligible = false
      reasons.push(`country ${country} not allowed`)
    } else {
      reasons.push(`country ${country} fits`)
    }
  }
  if (reasons.length === 0) reasons.push("open eligibility (no limits set)")
  return { eligible, reasons, rules }
}
