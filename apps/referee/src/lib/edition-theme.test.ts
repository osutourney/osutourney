import { describe, expect, it } from "vitest"
import { editionThemeStyle } from "./edition-theme"

describe("editionThemeStyle", () => {
  it("returns empty style when no palette is present", () => {
    expect(editionThemeStyle({ edition: { name: "Draft" } })).toEqual({})
  })

  it("applies edition.colors onto CSS variables", () => {
    const style = editionThemeStyle({
      edition: {
        colors: { primary: "#ff5500", background: "#101820", text: "#f0f4f8" },
      },
    }) as Record<string, string>

    expect(style["--primary"]).toBe("#ff5500")
    expect(style["--background"]).toBe("#101820")
    expect(style["--foreground"]).toBe("#f0f4f8")
    expect(style["--scrollbar-thumb"]).toContain("#ff5500")
    expect(style.accentColor).toBe("#ff5500")
  })

  it("lets edition colors win over tournament settings.colors", () => {
    const style = editionThemeStyle({
      tournament: { settings: { colors: { primary: "#111111" } } },
      edition: { colors: { primary: "#abcdef" } },
    }) as Record<string, string>

    expect(style["--primary"]).toBe("#abcdef")
  })
})
