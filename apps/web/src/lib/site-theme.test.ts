import { describe, expect, it } from "vitest"
import { editionThemeStyle } from "./edition-portal-theme"
import { siteThemeStyle } from "./site-theme"

describe("theme is colors + images only", () => {
  it("emits no font, shape or effect tokens even if an old theme still stores them", () => {
    const style = siteThemeStyle({
      tournament: {
        settings: {
          theme: {
            colors: { primary: "#ff0000" },
            fonts: { bodyWeight: 500 },
            sizes: { radius: "xl", cardStyle: "glass" },
            backgroundEffects: { blur: 8 },
          },
        },
      },
    }) as Record<string, string>
    expect(style["--primary"]).toBe("#ff0000")
    for (const key of ["--site-radius", "--card-surface", "--font-weight-body", "--site-background-blur"]) {
      expect(style[key]).toBeUndefined()
    }
  })

  it("maps theme images to CSS variables", () => {
    const style = siteThemeStyle({
      tournament: {
        settings: { theme: { images: { background: "https://cdn.test/bg.png", banner: "https://cdn.test/b.png" } } },
      },
    }) as Record<string, string>
    expect(style["--site-background-image"]).toBe("url(https://cdn.test/bg.png)")
    expect(style["--site-banner"]).toBe("url(https://cdn.test/b.png)")
  })
})

describe("tournament and edition share one theme", () => {
  const live = {
    settings: { colors: { primary: "#ff0000", background: "#101010", surface: "#202020" } },
  }
  // A draft edition: empty viewer colors (only filled by a completion snapshot), empty legacy theme.
  const draftEdition = { status: "draft", colors: {}, portal: { theme: {} }, settings: {} }

  it("gives an unpublished edition exactly the tournament look", () => {
    const tournamentOnly = siteThemeStyle({ tournament: live }) as Record<string, string>
    const edition = siteThemeStyle({ tournament: live, edition: draftEdition }) as Record<string, string>
    expect(edition).toEqual(tournamentOnly)
    expect(edition["--primary"]).toBe("#ff0000")
  })

  it("keeps the edition wrapper on the same tokens (apart from the optional backdrop)", () => {
    const base = siteThemeStyle({ tournament: live }) as Record<string, string>
    expect(editionThemeStyle({ tournament: live, edition: draftEdition })).toEqual(base)
  })

  it("lets the edition override only the colors it sets", () => {
    const edition = { ...draftEdition, portal: { theme: { colors: { accent: "#00ff00" } } } }
    const style = siteThemeStyle({ tournament: live, edition }) as Record<string, string>
    expect(style["--primary"]).toBe("#ff0000")
    expect(style["--accent"]).toBe("#00ff00")
  })

  it("does not mix the cards of the tournament with the background of the edition", () => {
    const blue = {
      settings: { colors: { primary: "#38BDF8", accent: "#22D3EE", background: "#082F49", surface: "#0F3B54", secondary: "#0C4A6E", border: "#1E5A78", link: "#7DD3FC", danger: "#ff0000" } },
    }
    const green = { ...draftEdition, colors: { primary: "#4ADE80", background: "#052E16" } }
    const style = siteThemeStyle({ tournament: blue, edition: green }) as Record<string, string>
    for (const key of ["--card", "--popover", "--muted", "--border"]) {
      expect(style[key]).toMatch(/#4ADE80 \d+%, #052E16/)
    }
    expect(style["--link"]).toBe("#4ADE80")
    expect(style["--destructive"]).toBe("#ff0000")
  })

  it("writes dark text on a light background when the theme has no text color", () => {
    const style = siteThemeStyle({ tournament: { settings: { colors: { background: "#ffffff" } } } }) as Record<string, string>
    expect(style["--foreground"]).toBe("#0b1220")
  })

  it("ignores legacy empty overrides left in an old portal theme", () => {
    const legacy = { ...draftEdition, portal: { theme: { primaryColor: "", backgroundColor: " ", colors: {} } } }
    const style = siteThemeStyle({ tournament: live, edition: legacy }) as Record<string, string>
    expect(style).toEqual(siteThemeStyle({ tournament: live }) as Record<string, string>)
  })
})

describe("brand font", () => {
  const tournament = (font: string) => ({ settings: { theme: { font } } })

  it("applies one of the self-hosted families", () => {
    expect(siteThemeStyle({ tournament: tournament("clean") })).toMatchObject({ "--font-sans": expect.stringContaining("Inter") })
  })

  it("leaves the platform font for default and unknown values", () => {
    for (const font of ["default", "url(x)"]) {
      expect(siteThemeStyle({ tournament: tournament(font) })).not.toHaveProperty("--font-sans")
    }
  })

  it("keeps the font a completed edition was frozen with", () => {
    const edition = {
      status: "completed",
      settings: { brandingSnapshotAt: "2026-01-01T00:00:00Z", brandingTheme: { background: null, font: "mono" } },
    }
    expect(siteThemeStyle({ tournament: tournament("clean"), edition })).toMatchObject({
      "--font-sans": expect.stringContaining("Mono"),
    })
  })
})
