import { describe, expect, it } from "vitest"
import { draftFromTournament, fontFileOf, hasErrors, patchFromDraft, validateDraft } from "./branding-draft"

const tournament = {
  settings: {
    colors: { primary: "#ff0000", heading: "#ffffff", bogus: "#000" },
    theme: {
      fonts: {
        googleBodyFont: "Inter",
        headingFont: "Nunito Sans, sans-serif",
        customFontRole: "heading",
        bodyWeight: 500,
        headingFontFile: "https://cdn/h.woff2",
      },
      sizes: { scale: 1.1, radius: "lg", radiusPx: 12, cardStyle: "glass", borderWidth: "thick" },
      backgroundEffects: { blur: 10, brightness: 0.8, opacity: 0.7, overlay: "#000000", overlayOpacity: 0.4 },
    },
  },
}

describe("branding draft", () => {
  it("reads palette, fonts and sizes from the tournament", () => {
    const draft = draftFromTournament(tournament)
    expect(draft.colors.primary).toBe("#ff0000")
    expect(draft.colors.heading).toBe("#ffffff")
    expect(draft.colors.accent).toBe("")
    expect(draft.fonts.body).toBe("Inter")
    expect(draft.fonts.heading).toBe("")
    expect(draft.fonts.bodyWeight).toBe("500")
    expect(draft.fonts.customFontRole).toBe("heading")
    expect(draft.sizes).toMatchObject({
      scale: "1.1",
      radius: "lg",
      radiusPx: "12",
      cardStyle: "glass",
      borderWidth: "thick",
      density: "",
      shadow: "",
      atmosphere: "",
      chipStyle: "",
    })
    expect(draft.backgroundEffects).toMatchObject({
      blur: "10", brightness: "0.8", opacity: "0.7", overlay: "#000000", overlayOpacity: "0.4", contrast: "",
    })
  })

  it("builds a patch that clears empty keys, keeps unknown stacks and omits uploaded files", () => {
    const draft = draftFromTournament(tournament)
    draft.fonts.body = ""
    draft.sizes.radius = ""
    const patch = patchFromDraft(draft, tournament)
    expect(patch.colors).toEqual({ primary: "#ff0000", heading: "#ffffff" })
    expect(patch.fonts).toMatchObject({
      googleBodyFont: null,
      bodyFont: null,
      headingFont: "Nunito Sans, sans-serif",
      googleHeadingFont: null,
      customFontUrl: null,
      customFontRole: null,
      bodyWeight: 500,
      headingWeight: null,
      baseSize: null,
    })
    expect(patch.fonts).not.toHaveProperty("headingFontFile")
    expect(patch.sizes).toMatchObject({ scale: 1.1, radius: null, radiusPx: 12, density: null, cardStyle: "glass" })
    expect(patch.backgroundEffects).toMatchObject({
      blur: 10, brightness: 0.8, opacity: 0.7, overlay: "#000000", overlayOpacity: 0.4, contrast: null, saturate: null,
    })
  })

  it("maps a system stack name to bodyFont and a typed family to the Google key", () => {
    const draft = draftFromTournament(tournament)
    draft.fonts.body = "System serif"
    draft.fonts.heading = "Bebas Neue"
    const patch = patchFromDraft(draft, tournament)
    expect(patch.fonts.googleBodyFont).toBeNull()
    expect(String(patch.fonts.bodyFont)).toContain("Georgia")
    expect(patch.fonts.googleHeadingFont).toBe("Bebas Neue")
    expect(patch.fonts.headingFont).toBeNull()
    expect(draftFromTournament({ settings: { theme: { fonts: { bodyFont: patch.fonts.bodyFont } } } }).fonts.body)
      .toBe("System serif")
  })

  it("flags invalid colors, legacy font urls and out-of-range values", () => {
    const draft = draftFromTournament(tournament)
    expect(hasErrors(validateDraft(draft, tournament))).toBe(false)
    draft.colors.accent = "javascript:alert(1)"
    draft.fonts.customFontUrl = "ftp://font"
    draft.sizes.scale = "3"
    draft.backgroundEffects.blur = "99"
    const errors = validateDraft(draft, tournament)
    expect(errors.colors).toEqual(["accent"])
    expect(errors.fonts).toBe(true)
    expect(errors.sizes).toBe(true)
    expect(errors.backgroundEffects).toBe(true)

    const range = draftFromTournament(tournament)
    range.fonts.baseSize = "40"
    range.sizes.radiusPx = "abc"
    const rangeErrors = validateDraft(range, tournament)
    expect(rangeErrors.fonts).toBe(true)
    expect(rangeErrors.sizes).toBe(true)
  })

  it("reads the uploaded font file per role", () => {
    expect(fontFileOf(tournament, "heading")).toBe("https://cdn/h.woff2")
    expect(fontFileOf(tournament, "body")).toBe("")
  })
})
