import type { CSSProperties } from "react"
import type { SiteThemeColors } from "@osutourney/contracts"
import { asRecord, pickThemeColors, SITE_THEME_COLOR_KEYS } from "@osutourney/contracts"
import { resolveThemeFonts, themeLevels } from "./site-theme-fonts"

type Bag = Record<string, unknown>

const asObject = asRecord as (value: unknown) => Bag

function pickUrl(value: unknown): string | undefined {
  return typeof value === "string" && /^https?:\/\//i.test(value) ? value : undefined
}

/** Legacy flat portal colors and the new grouped palette are both accepted. */
export function resolveThemeColors(theme: unknown): SiteThemeColors {
  const source = asObject(theme)
  const grouped = asObject(source.colors)
  const merged: Bag = { ...source }
  for (const key of SITE_THEME_COLOR_KEYS) {
    const legacy = source[`${key}Color`]
    const value = grouped[key] ?? source[key] ?? legacy
    if (typeof value === "string" && value.trim()) merged[key] = value.trim()
  }
  return pickThemeColors({ ...merged, ...grouped })
}

function mergeLayer(base: SiteThemeColors, layer: SiteThemeColors): SiteThemeColors {
  return { ...base, ...layer }
}

function collectThemes(levels: unknown[]): SiteThemeColors {
  return levels.reduce<SiteThemeColors>((acc, level) => {
    const source = asObject(level)
    const portal = asObject(source.portal)
    const settings = asObject(source.settings)
    const theme = source.theme ?? portal.theme ?? settings.theme
    // `settings.colors` is the tournament palette (Branding page); `colors` is the viewer-resolved
    // edition palette. An explicit `theme.colors` override beats both.
    const palette = mergeLayer(
      resolveThemeColors({ colors: settings.colors }),
      resolveThemeColors({ colors: source.colors }),
    )
    return mergeLayer(mergeLayer(acc, palette), resolveThemeColors(theme))
  }, {})
}

export type ThemeSources = {
  tournament?: unknown
  edition?: unknown
  divisions?: unknown[] | unknown
}

/** tournament → edition → division; undefined values inherit from the previous level. */
export function resolveSiteTheme(sources: ThemeSources): SiteThemeColors {
  const divisions = Array.isArray(sources.divisions)
    ? sources.divisions
    : sources.divisions
      ? [sources.divisions]
      : []
  return collectThemes([sources.tournament, sources.edition, ...divisions])
}

export function hasThemeColors(colors: SiteThemeColors | null | undefined): boolean {
  return Boolean(colors && Object.values(colors).some((value) => typeof value === "string" && value.trim()))
}

function hexChannel(hex: string): number | null {
  const raw = hex.trim().replace(/^#/, "")
  if (!/^[0-9a-fA-F]{6}$/.test(raw) && !/^[0-9a-fA-F]{3}$/.test(raw)) return null
  const full = raw.length === 3
    ? raw.split("").map((ch) => `${ch}${ch}`).join("")
    : raw
  return Number.parseInt(full, 16)
}

function hexRelativeLuminance(hex: string): number {
  const n = hexChannel(hex)
  if (n == null) return 0
  const r8 = (n >> 16) & 255
  const g8 = (n >> 8) & 255
  const b8 = n & 255
  const lin = [r8, g8, b8].map((channel) => {
    const v = channel / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!
}

/** Readable foreground for a solid brand color. */
export function onSolidColor(
  background: string,
  light = "#F5F5F7",
  dark = "#0B1220",
): string {
  return hexRelativeLuminance(background) > 0.45 ? dark : light
}

const RADIUS_VALUES: Record<string, string> = {
  none: "0",
  sm: "0.51rem",
  md: "0.68rem",
  lg: "1rem",
  xl: "1.25rem",
  full: "999px",
}

/** Cards never go fully round; "full" becomes a generous but sane corner. */
const CARD_RADIUS_VALUES: Record<string, string> = { ...RADIUS_VALUES, full: "2rem" }

const DENSITY_FACTORS: Record<string, string> = {
  compact: "0.85",
  comfortable: "1",
  spacious: "1.15",
}

const ATMOSPHERE_INTENSITY: Record<string, string> = {
  flat: "0",
  soft: "1",
  vivid: "1.55",
}

const ATMOSPHERE_GLASS_MIX: Record<string, string> = {
  flat: "88%",
  soft: "78%",
  vivid: "62%",
}

type ChipStyleTokens = { radius: string; surface: string; border: string }

const CHIP_STYLES: Record<string, ChipStyleTokens> = {
  subtle: {
    radius: "0.5rem",
    surface: "color-mix(in oklch, var(--muted) 80%, transparent)",
    border: "var(--border)",
  },
  pill: {
    radius: "999px",
    surface: "var(--chip-surface)",
    border: "var(--chip-border)",
  },
  bold: {
    radius: "999px",
    surface: "color-mix(in oklch, var(--accent) 45%, var(--surface-glass))",
    border: "color-mix(in oklch, var(--primary) 35%, transparent)",
  },
}

const BORDER_WIDTHS: Record<string, string> = { thin: "0.5px", default: "1px", thick: "2px" }

const SHADOWS: Record<string, string> = {
  none: "none",
  soft: "0 2px 10px color-mix(in oklab, black 14%, transparent)",
  strong: "0 14px 36px color-mix(in oklab, black 34%, transparent)",
}

/** `contentWidth: default` keeps the fluid layout, so only narrow/wide emit a limit. */
const CONTENT_WIDTHS: Record<string, string> = { narrow: "60rem", wide: "100rem" }

type CardStyleTokens = { border: string; shadow: string; surface?: string }

const CARD_STYLES: Record<string, CardStyleTokens> = {
  flat: { border: "transparent", shadow: SHADOWS.none! },
  outlined: { border: "var(--border)", shadow: SHADOWS.none! },
  elevated: { border: "transparent", shadow: SHADOWS.soft! },
  glass: { border: "var(--surface-glass-border)", shadow: SHADOWS.none!, surface: "var(--surface-glass)" },
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined
}

function applyChrome(sources: ThemeSources, style: Record<string, string>) {
  const levels = themeLevels(sources)
  const { body: bodyFont, heading: headingFont } = resolveThemeFonts(levels)
  let background: string | undefined
  let cover: string | undefined
  let banner: string | undefined
  // A deeper level only overrides the keys it actually sets.
  const sizesOut: Record<string, unknown> = {}
  const fontsOut: Record<string, unknown> = {}
  const effectsOut: Record<string, unknown> = {}
  const SIZE_KEYS = [
    "scale", "radius", "radiusPx", "radiusButtons", "radiusCards", "radiusInputs",
    "density", "borderWidth", "shadow", "cardStyle", "atmosphere", "chipStyle", "contentWidth",
  ]
  const FONT_KEYS = ["bodyWeight", "headingWeight", "baseSize", "headingScale", "lineHeight", "letterSpacing"]
  const EFFECT_KEYS = ["blur", "brightness", "contrast", "saturate", "opacity", "overlay", "overlayOpacity"]

  for (const level of levels) {
    const source = asObject(level)
    const portal = asObject(source.portal)
    const settings = asObject(source.settings)
    const theme = asObject(source.theme ?? portal.theme ?? settings.theme)
    const sizes = asObject(theme.sizes)
    const fonts = asObject(theme.fonts)
    const images = asObject(theme.images)
    const effects = asObject(theme.backgroundEffects)
    background = pickUrl(images.background ?? settings.background) ?? background
    cover = pickUrl(images.cover ?? source.cover ?? source.banner) ?? cover
    banner = pickUrl(images.banner ?? source.banner) ?? banner
    for (const key of SIZE_KEYS) if (sizes[key] != null) sizesOut[key] = sizes[key]
    for (const key of FONT_KEYS) if (fonts[key] != null) fontsOut[key] = fonts[key]
    for (const key of EFFECT_KEYS) if (effects[key] != null) effectsOut[key] = effects[key]
  }

  if (bodyFont) {
    style["--font-body"] = bodyFont
    style.fontFamily = bodyFont
  }
  if (headingFont) style["--font-heading"] = headingFont
  if (background) style["--site-background-image"] = `url(${background})`
  if (cover) style["--site-cover"] = `url(${cover})`
  if (banner) style["--site-banner"] = `url(${banner})`

  applySizes(sizesOut, style)
  applyTypography(fontsOut, style)
  applyBackgroundEffects(effectsOut, style)
}

function applySizes(sizes: Bag, style: Record<string, string>) {
  const scale = asNumber(sizes.scale)
  if (scale !== undefined) style["--site-scale"] = String(scale)

  const radiusPx = asNumber(sizes.radiusPx)
  const radius = asString(sizes.radius)
  if (radiusPx !== undefined) style["--site-radius"] = `${radiusPx}px`
  else if (radius) style["--site-radius"] = RADIUS_VALUES[radius] ?? "1rem"

  const groups = [
    ["radiusButtons", "--radius-buttons", RADIUS_VALUES],
    ["radiusCards", "--radius-cards", CARD_RADIUS_VALUES],
    ["radiusInputs", "--radius-inputs", RADIUS_VALUES],
  ] as const
  for (const [key, token, values] of groups) {
    const step = asString(sizes[key])
    if (step && values[step]) style[token] = values[step]!
  }

  const density = asString(sizes.density)
  if (density) {
    style["--site-density"] = density
    style["--site-density-factor"] = DENSITY_FACTORS[density] ?? "1"
  }

  const atmosphere = asString(sizes.atmosphere)
  if (atmosphere && ATMOSPHERE_INTENSITY[atmosphere]) {
    style["--atmosphere-intensity"] = ATMOSPHERE_INTENSITY[atmosphere]!
    style["--site-glass-mix"] = ATMOSPHERE_GLASS_MIX[atmosphere] ?? "78%"
  }

  const chipStyle = asString(sizes.chipStyle)
  const chip = chipStyle ? CHIP_STYLES[chipStyle] : undefined
  if (chip) {
    style["--site-chip-radius"] = chip.radius
    style["--chip-surface"] = chip.surface
    style["--chip-border"] = chip.border
    style["--chip-radius"] = chip.radius
  }

  const borderWidth = asString(sizes.borderWidth)
  if (borderWidth && BORDER_WIDTHS[borderWidth]) style["--border-width"] = BORDER_WIDTHS[borderWidth]!

  const cardStyle = asString(sizes.cardStyle)
  const card = cardStyle ? CARD_STYLES[cardStyle] : undefined
  const shadow = asString(sizes.shadow)
  const shadowValue = shadow ? SHADOWS[shadow] : undefined
  if (card) {
    style["--card-border-color"] = card.border
    style["--card-shadow"] = card.shadow
    if (card.surface) style["--card-surface"] = card.surface
  }
  // An explicit shadow choice beats the card style default.
  if (shadowValue) style["--card-shadow"] = shadowValue

  const contentWidth = asString(sizes.contentWidth)
  if (contentWidth && CONTENT_WIDTHS[contentWidth]) style["--content-max"] = CONTENT_WIDTHS[contentWidth]!
}

function applyTypography(fonts: Bag, style: Record<string, string>) {
  const bodyWeight = asNumber(fonts.bodyWeight)
  const headingWeight = asNumber(fonts.headingWeight)
  const baseSize = asNumber(fonts.baseSize)
  const headingScale = asNumber(fonts.headingScale)
  const lineHeight = asNumber(fonts.lineHeight)
  const letterSpacing = asNumber(fonts.letterSpacing)
  if (bodyWeight !== undefined) style["--font-weight-body"] = String(bodyWeight)
  if (headingWeight !== undefined) style["--font-weight-heading"] = String(headingWeight)
  // `baseSize` is px; the tokens work in rem against a 16px root.
  if (baseSize !== undefined) style["--font-scale"] = String(Number((baseSize / 16).toFixed(4)))
  if (headingScale !== undefined) style["--heading-scale"] = String(headingScale)
  if (lineHeight !== undefined) style["--line-height-base"] = String(lineHeight)
  if (letterSpacing !== undefined) style["--letter-spacing"] = `${letterSpacing}em`
}

function applyBackgroundEffects(effects: Bag, style: Record<string, string>) {
  const blur = asNumber(effects.blur)
  const brightness = asNumber(effects.brightness)
  const contrast = asNumber(effects.contrast)
  const saturate = asNumber(effects.saturate)
  const opacity = asNumber(effects.opacity)
  const overlay = asString(effects.overlay)
  const overlayOpacity = asNumber(effects.overlayOpacity)

  if (blur !== undefined) {
    style["--site-background-blur"] = `${blur}px`
    // Scale the layer so blurred edges do not show empty corners.
    if (blur > 0) style["--site-background-scale"] = "1.08"
  }
  if (brightness !== undefined) style["--site-background-brightness"] = String(brightness)
  if (contrast !== undefined) style["--site-background-contrast"] = String(contrast)
  if (saturate !== undefined) style["--site-background-saturate"] = String(saturate)
  if (opacity !== undefined) style["--site-background-opacity"] = String(opacity)
  if (overlay) style["--site-background-overlay"] = overlay
  if (overlayOpacity !== undefined) style["--site-background-overlay-opacity"] = String(overlayOpacity)
}

/**
 * Full brand remap for public portal / hub surfaces. Completes foreground,
 * sidebar, and ring tokens so custom theme does not mix with platform defaults.
 */
export function siteThemeStyle(sources: ThemeSources): CSSProperties {
  const colors = resolveSiteTheme(sources)
  const style: Record<string, string> = {}
  applyChrome(sources, style)

  if (!hasThemeColors(colors)) return style as CSSProperties

  const primary = colors.primary ?? "#3e9ad6"
  const accent = colors.accent ?? primary
  const secondary = colors.secondary ?? "#1e293b"
  const background = colors.background ?? "#0b0f14"
  const text = colors.text ?? "#f8fafc"
  const surface = colors.surface ?? "#151b23"
  const muted = colors.muted ?? "#94a3b8"
  const border = colors.border ?? "#273244"
  const link = colors.link ?? accent
  const onPrimary = onSolidColor(primary, text, background)
  const onAccent = onSolidColor(accent, text, background)

  style["--primary"] = primary
  style["--primary-foreground"] = onPrimary
  style["--secondary"] = secondary
  style["--secondary-foreground"] = text
  style["--accent"] = accent
  style["--accent-foreground"] = onAccent
  style["--background"] = background
  style["--site-background"] = background
  style["--foreground"] = text
  style["--text"] = text
  style["--card"] = surface
  style["--card-foreground"] = text
  style["--popover"] = surface
  style["--popover-foreground"] = text
  style["--surface"] = surface
  style["--muted"] = secondary
  style["--muted-foreground"] = muted
  style["--border"] = border
  style["--input"] = border
  style["--ring"] = primary
  style["--link"] = link
  style["--sidebar"] = colors.sidebar ?? `color-mix(in oklab, ${background} 78%, ${primary} 22%)`
  if (colors.heading) style["--heading-color"] = colors.heading
  if (colors.success) style["--success"] = colors.success
  if (colors.warning) style["--warning"] = colors.warning
  if (colors.danger) style["--destructive"] = colors.danger
  style["--sidebar-foreground"] = text
  style["--sidebar-primary"] = primary
  style["--sidebar-primary-foreground"] = onPrimary
  style["--sidebar-accent"] = `color-mix(in oklab, ${primary} 28%, ${background} 72%)`
  style["--sidebar-accent-foreground"] = text
  style["--sidebar-border"] = `color-mix(in oklab, ${border} 70%, ${primary} 30%)`
  style["--sidebar-ring"] = primary
  style["--scrollbar-thumb"] = `color-mix(in oklch, ${primary} 55%, transparent)`
  style["--scrollbar-thumb-hover"] = `color-mix(in oklch, ${primary} 72%, transparent)`
  style["--scrollbar-thumb-active"] = `color-mix(in oklch, ${primary} 88%, ${text} 6%)`
  style["--scrollbar-track"] = `color-mix(in oklch, ${secondary} 40%, transparent)`
  style.backgroundColor = background
  style.color = text

  return style as CSSProperties
}

/**
 * Dashboard chrome: same brand colors as the portal, with softer rail/cards so
 * ops UI stays readable while still using the custom theme (not platform mix).
 */
export function dashboardThemeStyle(sources: ThemeSources): CSSProperties {
  const base = siteThemeStyle(sources) as Record<string, string>
  const colors = resolveSiteTheme(sources)
  if (!hasThemeColors(colors)) return base as CSSProperties

  const primary = colors.primary ?? base["--primary"] ?? "#3e9ad6"
  const background = colors.background ?? base["--background"] ?? "#0b0f14"
  const surface = colors.surface ?? base["--surface"] ?? "#151b23"
  const border = colors.border ?? base["--border"] ?? "#273244"

  return {
    ...base,
    ["--card" as string]: `color-mix(in oklab, ${surface} 88%, ${background} 12%)`,
    ["--popover" as string]: `color-mix(in oklab, ${surface} 88%, ${background} 12%)`,
    ["--sidebar" as string]: colors.sidebar ?? `color-mix(in oklab, ${background} 90%, ${primary} 10%)`,
    ["--sidebar-accent" as string]: `color-mix(in oklab, ${primary} 16%, ${background} 84%)`,
    ["--sidebar-border" as string]: `color-mix(in oklab, ${border} 82%, ${primary} 18%)`,
  } as CSSProperties
}
