import { describe, expect, it } from "vitest"
import { DEFAULT_SLOT_PREFIX_COLORS, resolveSlotColor, withDefaultSlotColors } from "./mappool-slots"

describe("slot colors", () => {
  it("shows NM in green unless the edition picked its own color", () => {
    expect(resolveSlotColor("NM1")).toBe("#22C55E")
    expect(resolveSlotColor("NM1", { NM: "#123456" })).toBe("#123456")
  })

  it("takes the old default grey, saved with the settings, as no choice", () => {
    expect(resolveSlotColor("NM1", { NM: "#71717a" })).toBe("#22C55E")
    expect(withDefaultSlotColors({ NM: "#71717A", HD: "#000000" })).toMatchObject({ NM: "#22C55E", HD: "#000000" })
  })

  it("keeps the green of NM for NM", () => {
    const { NM, ...others } = DEFAULT_SLOT_PREFIX_COLORS
    expect(Object.values(others)).not.toContain(NM)
  })
})
