import { describe, expect, it } from "vitest"
import { dashboardEditionThemeStyle, editionThemeStyle } from "./edition-portal-theme"
import { dashboardThemeStyle, siteThemeStyle } from "./site-theme"

const tournament = (theme: Record<string, unknown>) => ({ settings: { theme } })
const styleOf = (theme: Record<string, unknown>) => siteThemeStyle({ tournament: tournament(theme) }) as Record<string, string>

describe("shape and density tokens", () => {
  it("emits nothing when the theme sets no sizes", () => {
    const style = styleOf({})
    expect(style["--site-radius"]).toBeUndefined()
    expect(style["--radius-cards"]).toBeUndefined()
    expect(style["--border-width"]).toBeUndefined()
    expect(style["--card-shadow"]).toBeUndefined()
    expect(style["--content-max"]).toBeUndefined()
  })

  it("maps the radius step, exact px and per-group radii", () => {
    const step = styleOf({ sizes: { radius: "xl", radiusButtons: "none", radiusCards: "full", radiusInputs: "sm" } })
    expect(step["--site-radius"]).toBe("1.25rem")
    expect(step["--radius-buttons"]).toBe("0")
    expect(step["--radius-cards"]).toBe("2rem")
    expect(step["--radius-inputs"]).toBe("0.51rem")

    const exact = styleOf({ sizes: { radius: "sm", radiusPx: 14 } })
    expect(exact["--site-radius"]).toBe("14px")
  })

  it("maps borders, shadow, card style and content width", () => {
    const style = styleOf({ sizes: { borderWidth: "thick", shadow: "strong", cardStyle: "glass", contentWidth: "narrow" } })
    expect(style["--border-width"]).toBe("2px")
    expect(style["--card-surface"]).toBe("var(--surface-glass)")
    expect(style["--card-border-color"]).toBe("var(--surface-glass-border)")
    expect(style["--card-shadow"]).toContain("0 14px")
    expect(style["--content-max"]).toBe("60rem")
    expect(styleOf({ sizes: { contentWidth: "default" } })["--content-max"]).toBeUndefined()
  })

  it("lets a card style supply the shadow unless one is chosen explicitly", () => {
    expect(styleOf({ sizes: { cardStyle: "elevated" } })["--card-shadow"]).toContain("0 2px")
    expect(styleOf({ sizes: { cardStyle: "elevated", shadow: "none" } })["--card-shadow"]).toBe("none")
  })

  it("maps density and typography scale tokens", () => {
    const style = styleOf({
      sizes: { density: "compact" },
      fonts: { bodyWeight: 500, headingWeight: 800, baseSize: 18, headingScale: 1.2, lineHeight: 1.6, letterSpacing: 0.02 },
    })
    expect(style["--site-density-factor"]).toBe("0.85")
    expect(style["--font-weight-body"]).toBe("500")
    expect(style["--font-weight-heading"]).toBe("800")
    expect(style["--font-scale"]).toBe("1.125")
    expect(style["--heading-scale"]).toBe("1.2")
    expect(style["--line-height-base"]).toBe("1.6")
    expect(style["--letter-spacing"]).toBe("0.02em")
  })

  it("maps atmosphere and chip style tokens", () => {
    const vivid = styleOf({ sizes: { atmosphere: "vivid", chipStyle: "bold" } })
    expect(vivid["--atmosphere-intensity"]).toBe("1.55")
    expect(vivid["--site-glass-mix"]).toBe("62%")
    expect(vivid["--chip-radius"]).toBe("999px")
    expect(vivid["--chip-surface"]).toContain("var(--accent)")
    expect(styleOf({ sizes: { atmosphere: "flat" } })["--atmosphere-intensity"]).toBe("0")
    expect(styleOf({ sizes: { chipStyle: "subtle" } })["--site-chip-radius"]).toBe("0.5rem")
  })

  it("ignores null values coming from a draft patch", () => {
    const style = styleOf({ sizes: { radius: null, cardStyle: null }, fonts: { baseSize: null } })
    expect(style["--site-radius"]).toBeUndefined()
    expect(style["--card-border-color"]).toBeUndefined()
    expect(style["--font-scale"]).toBeUndefined()
  })
})

describe("tournament and edition share one theme", () => {
  const live = {
    settings: {
      colors: { primary: "#ff0000", background: "#101010", surface: "#202020" },
      theme: {
        fonts: { googleBodyFont: "Inter", bodyWeight: 500 },
        sizes: { radius: "xl", cardStyle: "glass", density: "compact" },
      },
    },
  }
  // A draft edition: empty viewer colors (they are only filled by a completion snapshot), empty portal theme.
  const draftEdition = {
    status: "draft",
    colors: {},
    portal: { theme: {}, pages: [] },
    settings: {},
  }

  it("gives an unpublished edition exactly the tournament look on the public site", () => {
    const tournamentOnly = siteThemeStyle({ tournament: live }) as Record<string, string>
    const edition = siteThemeStyle({ tournament: live, edition: draftEdition }) as Record<string, string>
    expect(edition).toEqual(tournamentOnly)
    expect(edition["--primary"]).toBe("#ff0000")
    expect(edition["--site-radius"]).toBe("1.25rem")
    expect(edition["--card-surface"]).toBe("var(--surface-glass)")
  })

  it("gives an unpublished edition exactly the tournament look in the dashboard", () => {
    const tournamentOnly = dashboardThemeStyle({ tournament: live }) as Record<string, string>
    const edition = dashboardThemeStyle({ tournament: live, edition: draftEdition }) as Record<string, string>
    expect(edition).toEqual(tournamentOnly)
  })

  it("keeps the edition wrappers on the same tokens (apart from the optional backdrop)", () => {
    const base = siteThemeStyle({ tournament: live }) as Record<string, string>
    expect(editionThemeStyle({ tournament: live, edition: draftEdition })).toEqual(base)
    expect(dashboardEditionThemeStyle({ tournament: live, edition: draftEdition })).toEqual(
      dashboardThemeStyle({ tournament: live }) as Record<string, string>,
    )
  })

  it("lets the edition override only what it sets", () => {
    const edition = {
      ...draftEdition,
      portal: { theme: { colors: { accent: "#00ff00" }, sizes: { radius: "sm" } } },
    }
    const style = siteThemeStyle({ tournament: live, edition }) as Record<string, string>
    expect(style["--primary"]).toBe("#ff0000")
    expect(style["--accent"]).toBe("#00ff00")
    expect(style["--site-radius"]).toBe("0.51rem")
    expect(style["--card-surface"]).toBe("var(--surface-glass)")
    expect(style["--site-density"]).toBe("compact")
  })

  it("ignores legacy empty overrides left in an old portal theme", () => {
    const legacy = {
      ...draftEdition,
      portal: { theme: { primaryColor: "", backgroundColor: " ", fontFamily: "", colors: {}, fonts: {}, sizes: {} } },
    }
    const style = siteThemeStyle({ tournament: live, edition: legacy }) as Record<string, string>
    expect(style).toEqual(siteThemeStyle({ tournament: live }) as Record<string, string>)
  })
})
