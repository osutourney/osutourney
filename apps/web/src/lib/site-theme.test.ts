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

  it("ignores legacy empty overrides left in an old portal theme", () => {
    const legacy = { ...draftEdition, portal: { theme: { primaryColor: "", backgroundColor: " ", colors: {} } } }
    const style = siteThemeStyle({ tournament: live, edition: legacy }) as Record<string, string>
    expect(style).toEqual(siteThemeStyle({ tournament: live }) as Record<string, string>)
  })
})
