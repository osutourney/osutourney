import { buildFormatPreset } from '@osutourney/contracts/format-presets';
import { describe, expect, it } from "vitest"
import { rosterRulesDraftFrom, rosterRulesFromDraft } from "./roster-rules-draft"

const same = (value: string) => value
const suiji = buildFormatPreset("suiji").rosterRules!

describe("roster rules draft", () => {
  it("stores what it reads", () => {
    const rules = {
      ...suiji,
      metric: "bws" as const,
      bws: { base: 0.989, exponent: 2.2, badgesSince: "2023-01-01", maxRank: 100_000 },
      statsFrozenAt: "2026-01-01T00:00:00.000Z",
    }
    expect(rosterRulesFromDraft(rosterRulesDraftFrom({ rosterRules: rules }, same), same)).toEqual({ ok: true, rules })
  })

  it("is null when the edition uses none of it", () => {
    expect(rosterRulesFromDraft(rosterRulesDraftFrom({}, same), same)).toEqual({ ok: true, rules: null })
  })

  it("says what is wrong and in which tier", () => {
    const draft = rosterRulesDraftFrom({ rosterRules: suiji }, same)
    const withTier = (index: number, patch: object) =>
      rosterRulesFromDraft({ ...draft, tiers: draft.tiers.map((tier, i) => (i === index ? { ...tier, ...patch } : tier)) }, same)
    expect(withTier(1, { from: "1" })).toEqual({ ok: false, error: "overlap", tier: "T2" })
    expect(withTier(2, { to: "10" })).toMatchObject({ ok: false, error: "reversed", tier: "T3" })
    expect(withTier(1, { name: "" })).toEqual({ ok: false, error: "name", tier: "#2" })
    expect(withTier(1, { name: "T1" })).toEqual({ ok: false, error: "name", tier: "T1" })
    expect(withTier(0, { teamMin: "x" })).toEqual({ ok: false, error: "number", tier: "T1" })
    expect(withTier(0, { teamMin: "3", teamMax: "1" })).toMatchObject({ ok: false, error: "reversed" })
    expect(rosterRulesFromDraft({ ...draft, metric: "bws" }, same)).toEqual({ ok: false, error: "bws" })
  })
})
