import { describe, expect, it } from "vitest"
import { siteThemeStyle } from "./site-theme"
import {
  BODY_FONT_FAMILY, CUSTOM_FONT_FAMILY, HEADING_FONT_FAMILY, googleFontsHref, resolveThemeFonts, themeLevels } from "./site-theme-fonts"

const tournament = (theme: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  settings: { theme, ...extra },
})

describe("theme fonts", () => {
  it("maps Google families to stacks and lists them for loading", () => {
    const fonts = resolveThemeFonts([
      tournament({ fonts: { googleBodyFont: "Inter", googleHeadingFont: "Space Grotesk" } }),
    ])
    expect(fonts.body).toContain('"Inter"')
    expect(fonts.heading).toContain('"Space Grotesk"')
    expect(fonts.googleFamilies).toEqual(["Inter", "Space Grotesk"])
    expect(googleFontsHref(fonts.googleFamilies)).toBe(
      "https://fonts.googleapis.com/css?family=Inter:400,600,700|Space+Grotesk:400,600,700&display=swap",
    )
  })

  it("lets a deeper level override only the roles it sets", () => {
    const fonts = resolveThemeFonts([
      tournament({ fonts: { googleBodyFont: "Inter", googleHeadingFont: "Orbitron" } }),
      { portal: { theme: { fonts: { googleBodyFont: "Lato" } } } },
    ])
    expect(fonts.body).toContain('"Lato"')
    expect(fonts.heading).toContain('"Orbitron"')
    expect(fonts.googleFamilies).toEqual(["Lato", "Orbitron"])
  })

  it("applies the custom font file to the chosen role", () => {
    const fonts = resolveThemeFonts([
      tournament({
        fonts: { googleBodyFont: "Inter", customFontUrl: "https://cdn/f.woff2", customFontRole: "heading" },
      }),
    ])
    expect(fonts.heading).toContain(CUSTOM_FONT_FAMILY)
    expect(fonts.body).toContain('"Inter"')
    expect(fonts.fontFiles).toEqual([{ family: CUSTOM_FONT_FAMILY, url: "https://cdn/f.woff2" }])
  })

  it("lets an uploaded file win over the Google choice for its own role only", () => {
    const fonts = resolveThemeFonts([
      tournament({
        fonts: {
          googleBodyFont: "Inter",
          googleHeadingFont: "Orbitron",
          headingFontFile: "https://cdn/h.woff2",
        },
      }),
    ])
    expect(fonts.body).toContain('"Inter"')
    expect(fonts.heading).toContain(HEADING_FONT_FAMILY)
    expect(fonts.googleFamilies).toEqual(["Inter"])
    expect(fonts.fontFiles).toEqual([{ family: HEADING_FONT_FAMILY, url: "https://cdn/h.woff2" }])
  })

  it("registers both role files and ignores non-http urls", () => {
    const fonts = resolveThemeFonts([
      tournament({
        fonts: { bodyFontFile: "https://cdn/b.woff2", headingFontFile: "javascript:alert(1)" },
      }),
    ])
    expect(fonts.body).toContain(BODY_FONT_FAMILY)
    expect(fonts.heading).toBeUndefined()
    expect(fonts.fontFiles).toHaveLength(1)
  })

  it("collects the weights and adds them to the Google request", () => {
    const fonts = resolveThemeFonts([
      tournament({ fonts: { googleBodyFont: "Inter", bodyWeight: 300, headingWeight: 800 } }),
    ])
    expect(fonts.weights).toEqual([300, 800])
    expect(googleFontsHref(fonts.googleFamilies, fonts.weights)).toBe(
      "https://fonts.googleapis.com/css?family=Inter:300,400,600,700,800&display=swap",
    )
  })

  it("rejects unsafe family names", () => {
    const fonts = resolveThemeFonts([tournament({ fonts: { googleBodyFont: 'x"; } body { display:none' } })])
    expect(fonts.body).toBeUndefined()
    expect(fonts.googleFamilies).toEqual([])
  })
})

describe("tournament palette in the theme cascade", () => {
  it("themes the whole site from settings.colors, with heading/sidebar/status overrides", () => {
    const style = siteThemeStyle({
      tournament: tournament({}, {
        colors: { primary: "#ff0000", sidebar: "#101010", heading: "#eeeeee", danger: "#aa0000" },
      }),
    }) as Record<string, string>
    expect(style["--primary"]).toBe("#ff0000")
    expect(style["--sidebar"]).toBe("#101010")
    expect(style["--heading-color"]).toBe("#eeeeee")
    expect(style["--destructive"]).toBe("#aa0000")
  })

  it("lets an explicit theme.colors override beat the palette", () => {
    const style = siteThemeStyle({
      tournament: tournament({ colors: { primary: "#00ff00" } }, { colors: { primary: "#ff0000" } }),
    }) as Record<string, string>
    expect(style["--primary"]).toBe("#00ff00")
  })

  it("uses the uploaded page background", () => {
    const style = siteThemeStyle({ tournament: tournament({}, { background: "https://cdn/bg.webp" }) }) as Record<string, string>
    expect(style["--site-background-image"]).toBe("url(https://cdn/bg.webp)")
  })

  it("applies background effect CSS variables", () => {
    const style = siteThemeStyle({
      tournament: tournament(
        { backgroundEffects: { blur: 12, brightness: 0.7, opacity: 0.5, overlay: "#112233", overlayOpacity: 0.3 } },
        { background: "https://cdn/bg.webp" },
      ),
    }) as Record<string, string>
    expect(style["--site-background-blur"]).toBe("12px")
    expect(style["--site-background-scale"]).toBe("1.08")
    expect(style["--site-background-brightness"]).toBe("0.7")
    expect(style["--site-background-opacity"]).toBe("0.5")
    expect(style["--site-background-overlay"]).toBe("#112233")
    expect(style["--site-background-overlay-opacity"]).toBe("0.3")
  })
})

describe("frozen edition typography", () => {
  const live = tournament(
    { fonts: { googleBodyFont: "Lato" }, sizes: { radius: "full" } },
    { background: "https://cdn/new-bg.webp" },
  )
  const completed = {
    status: "completed",
    settings: {
      brandingSnapshotAt: "2026-01-01T00:00:00.000Z",
      brandingTheme: {
        fonts: { googleBodyFont: "Inter" },
        sizes: { radius: "sm", density: "compact" },
        background: "https://cdn/old-bg.webp",
      },
    },
  }

  it("ignores later tournament fonts, sizes and background", () => {
    const style = siteThemeStyle({ tournament: live, edition: completed }) as Record<string, string>
    expect(style["--font-body"]).toContain('"Inter"')
    expect(style["--site-radius"]).toBe("0.51rem")
    expect(style["--site-density"]).toBe("compact")
    expect(style["--site-background-image"]).toBe("url(https://cdn/old-bg.webp)")
    expect(resolveThemeFonts(themeLevels({ tournament: live, edition: completed })).googleFamilies).toEqual(["Inter"])
  })

  it("does not inherit fonts the tournament added after completion", () => {
    const blank = { ...completed, settings: { ...completed.settings, brandingTheme: { fonts: {}, sizes: {}, background: null } } }
    const style = siteThemeStyle({ tournament: live, edition: blank }) as Record<string, string>
    expect(style["--font-body"]).toBeUndefined()
    expect(style["--site-radius"]).toBeUndefined()
    expect(style["--site-background-image"]).toBeUndefined()
  })

  it("keeps following the tournament for live and legacy editions", () => {
    const active = siteThemeStyle({ tournament: live, edition: { status: "active" } }) as Record<string, string>
    expect(active["--font-body"]).toContain('"Lato"')
    const legacy = siteThemeStyle({ tournament: live, edition: { status: "completed", settings: {} } }) as Record<string, string>
    expect(legacy["--font-body"]).toContain('"Lato"')
  })
})