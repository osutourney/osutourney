import { describe, expect, it } from "vitest"
import { hasRoundRuleOverrides, withoutRoundRules } from "./round-rules"

describe("round rules", () => {
  it("detects overrides", () => {
    expect(hasRoundRuleOverrides({ code: "ro16", enabled: true })).toBe(false)
    expect(hasRoundRuleOverrides({ code: "ro16", playersPerSide: 2 })).toBe(true)
    expect(hasRoundRuleOverrides(null)).toBe(false)
  })

  it("removes only the rule keys", () => {
    const settings = { code: "ro16", enabled: true, playersPerSide: 2, draft: { preset: "classic" } }
    expect(withoutRoundRules(settings)).toEqual({ code: "ro16", enabled: true })
  })
})
