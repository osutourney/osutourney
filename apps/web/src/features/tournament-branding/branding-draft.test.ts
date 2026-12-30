import { describe, expect, it } from "vitest"
import { draftFromTournament, hasErrors, patchFromDraft, validateDraft } from "./branding-draft"

describe("branding draft", () => {
  it("reads the tournament palette and ignores legacy fonts and sizes", () => {
    const draft = draftFromTournament({
      settings: { colors: { primary: "#112233" }, theme: { fonts: { bodyWeight: 500 }, sizes: { radius: "xl" } } },
    })
    expect(draft.colors.primary).toBe("#112233")
    expect(draft.colors.accent).toBe("")
    expect(Object.keys(draft)).toEqual(["font", "colors"])
    expect(draft.font).toBe("default")
  })

  it("sends only the filled colors", () => {
    const draft = draftFromTournament({ settings: { colors: { primary: "#112233" } } })
    draft.colors.accent = " #445566 "
    expect(patchFromDraft(draft)).toEqual({ font: "default", colors: { primary: "#112233", accent: "#445566" } })
  })

  it("flags invalid colors", () => {
    const draft = draftFromTournament(undefined)
    draft.colors.primary = "not-a-color"
    const errors = validateDraft(draft)
    expect(errors.colors).toEqual(["primary"])
    expect(hasErrors(errors)).toBe(true)
    expect(hasErrors(validateDraft(draftFromTournament(undefined)))).toBe(false)
  })
})
