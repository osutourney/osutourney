import { bwsConfigSchema, rosterRulesSchema } from '@osutourney/contracts/roster-rules';
import { readRosterRules, type RosterMetric, type RosterRules } from '@osutourney/rules/roster-rules';

/** Roster rules as the settings form holds them: text, so that a field can be left empty. */
export type TierDraft = {
  name: string
  from: string
  to: string
  teamMin: string
  teamMax: string
  mapMin: string
  mapMax: string
}

export type RosterRulesDraft = {
  metric: RosterMetric
  tiers: TierDraft[]
  useBws: boolean
  bwsBase: string
  bwsExponent: string
  badgesSince: string
  bwsMaxRank: string
  /** Wall-clock value of the edition time zone. */
  frozenAt: string
}

export type RosterRulesError = "number" | "name" | "reversed" | "overlap" | "bws" | "invalid"

const text = (value: number | null) => (value == null ? "" : String(value))
const DEFAULT_BWS = bwsConfigSchema.parse({})

export const tierDraftFrom = (tier: RosterRules["tiers"][number]): TierDraft => ({
  name: tier.name,
  from: text(tier.from),
  to: text(tier.to),
  teamMin: tier.perTeam.min ? String(tier.perTeam.min) : "",
  teamMax: text(tier.perTeam.max),
  mapMin: tier.perMap.min ? String(tier.perMap.min) : "",
  mapMax: text(tier.perMap.max),
})

export function rosterRulesDraftFrom(editionSettings: unknown, toInput: (iso: string) => string): RosterRulesDraft {
  const rules = readRosterRules(editionSettings)
  const bws = rules?.bws ?? DEFAULT_BWS
  return {
    metric: rules?.metric ?? "rank",
    tiers: (rules?.tiers ?? []).map(tierDraftFrom),
    useBws: rules?.bws != null,
    bwsBase: String(bws.base),
    bwsExponent: String(bws.exponent),
    badgesSince: bws.badgesSince ?? "",
    bwsMaxRank: text(bws.maxRank),
    frozenAt: rules?.statsFrozenAt ? toInput(rules.statsFrozenAt) : "",
  }
}

/** The rules to store (`null` when the form uses none), or what is wrong and in which tier. */
export function rosterRulesFromDraft(
  draft: RosterRulesDraft,
  toIso: (value: string) => string | null | undefined,
): { ok: true; rules: RosterRules | null } | { ok: false; error: RosterRulesError; tier?: string } {
  if (!draft.tiers.length && !draft.useBws && !draft.frozenAt) return { ok: true, rules: null }
  const number = (value: string) => (value.trim() === "" ? null : Number(value.replace(/[,\s]/g, "")))
  const parsed = rosterRulesSchema.safeParse({
    metric: draft.metric,
    tiers: draft.tiers.map((tier) => ({
      name: tier.name,
      from: number(tier.from),
      to: number(tier.to),
      perTeam: { min: number(tier.teamMin) ?? 0, max: number(tier.teamMax) },
      perMap: { min: number(tier.mapMin) ?? 0, max: number(tier.mapMax) },
    })),
    bws: draft.useBws
      ? {
          base: number(draft.bwsBase) ?? DEFAULT_BWS.base,
          exponent: number(draft.bwsExponent) ?? DEFAULT_BWS.exponent,
          badgesSince: draft.badgesSince || null,
          maxRank: number(draft.bwsMaxRank),
        }
      : null,
    statsFrozenAt: draft.frozenAt ? toIso(draft.frozenAt) : null,
  })
  if (parsed.success) return { ok: true, rules: parsed.data }
  const issue = parsed.error.issues[0]!
  const [root, index, field] = issue.path
  if (root === "bws") return { ok: false, error: draft.useBws ? "number" : "bws" }
  if (root !== "tiers") return { ok: false, error: "invalid" }
  const tier = draft.tiers[Number(index)]?.name || `#${Number(index) + 1}`
  if (field === "name") return { ok: false, error: "name", tier }
  if (issue.code !== "custom") return { ok: false, error: "number", tier }
  return { ok: false, error: field === "from" ? "overlap" : "reversed", tier }
}
