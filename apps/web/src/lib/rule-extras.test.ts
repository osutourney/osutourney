import { describe, expect, it } from "vitest"
import {
  applyRuleExtras,
  coerceRollOutcome,
  EMPTY_RULE_EXTRAS,
  readRuleExtras,
  rollChoosesContext,
  rollOutcomesForDraft,
} from "./rule-extras"

describe("rule-extras", () => {
  it("reads primary over fallback and maps timer minutes", () => {
    const extras = readRuleExtras(
      { draft: { maxSameModPickStreak: 2 }, timers: { lateBanSec: 600 } },
      { timers: { lateBanSec: 60, autoForfeitSec: 1200 }, mp: { teamMode: "TeamVS" }, rollOutcome: "winner_first_pick" },
    )
    expect(extras).toMatchObject({
      maxSameModPickStreak: "2",
      lateBanMin: "10",
      autoForfeitMin: "20",
      rollOutcome: "winner_first_pick",
      mpTeamMode: "TeamVS",
    })
  })

  it("applies extras and persists double pick/ban when enabled", () => {
    const patch = applyRuleExtras(
      { draft: { preset: "classic", doubleBan: true, banOrder: "abab" }, timers: { joinSec: 600, lateBanSec: 60 } },
      {
        ...EMPTY_RULE_EXTRAS,
        doublePick: true,
        doubleBan: false,
        maxSameModBanStreak: "1",
        lineupLockMin: "15",
        mpExtraSlots: "3",
        rollOutcome: "winner_first_ban",
      },
    )
    expect(patch.draft).toEqual({
      preset: "classic",
      protectOrder: "abab",
      banOrder: "abab",
      doublePick: true,
      blindProtects: false,
      tierBan: null,
      secondBan: null,
      maxSameModBanStreak: 1,
    })
    expect(patch.draft.doubleBan).toBeUndefined()
    expect(patch.rollOutcome).toBe("winner_first_ban")
    expect(patch.timers.lineupLockSec).toBe(900)
    expect(patch.mp.extraSlots).toBe(3)
  })

  it("lets a round turn off the tier ban and blind protects of the edition", () => {
    const edition = { draft: { blindProtects: true, tierBan: { tier: "T1", perTeam: 2 } } }
    expect(readRuleExtras({ draft: {} }, edition)).toMatchObject({ blindProtects: true, tierBan: "T1", tierBansPerTeam: "2" })

    const off = applyRuleExtras({}, { ...readRuleExtras({}, edition), blindProtects: false, tierBan: "" })
    expect(readRuleExtras(off, edition)).toMatchObject({ blindProtects: false, tierBan: "" })
  })

  it("filters roll outcomes by bans and protects", () => {
    expect(rollOutcomesForDraft(0, 0)).toEqual([])
    expect(rollOutcomesForDraft(2, 0)).toEqual([
      "winner_chooses",
      "winner_first_pick",
      "winner_first_ban",
      "higher_seed_chooses",
    ])
    expect(rollOutcomesForDraft(2, 1)).toEqual([
      "winner_chooses",
      "winner_first_pick",
      "winner_first_protect_ban",
      "higher_seed_chooses",
    ])
    expect(rollChoosesContext(2, 0)).toBe("bans")
    expect(rollChoosesContext(2, 1)).toBe("protects")
    expect(coerceRollOutcome("winner_first_ban", rollOutcomesForDraft(2, 1))).toBe("winner_chooses")
    expect(coerceRollOutcome("winner_first_protect_ban", rollOutcomesForDraft(2, 1))).toBe(
      "winner_first_protect_ban",
    )
  })
})
