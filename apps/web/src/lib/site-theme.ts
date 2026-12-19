import type { CSSProperties } from "react"
import type { SiteThemeColors } from "@osutourney/contracts"
import {
  asRecord,
  isEditionBrandFrozen,
  pickThemeColors,
  readEditionBrandingTheme,
  SITE_THEME_COLOR_KEYS,
} from "@osutourney/contracts"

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

export type ThemeCascade = { tournament?: unknown; edition?: unknown; divisions?: unknown[] | unknown }

function omit(bag: Bag, keys: string[]): Bag {
  return Object.fromEntries(Object.entries(bag).filter(([key]) => !keys.includes(key)))
}

/** The tournament without its live background image (a frozen edition keeps its snapshot). */
function withoutLiveBackground(tournament: unknown): Bag {
  const source = asObject(tournament)
  const settings = asObject(source.settings)
  const theme = asObject(settings.theme)
  const images = omit(asObject(theme.images), ["background"])
  return { ...source, settings: { ...omit(settings, ["background"]), theme: { ...theme, images } } }
}

/**
 * Ordered theme levels: tournament → edition → divisions. A completed edition renders the
 * background it was snapshotted with, so later tournament changes never reach it. Editions
 * completed before snapshots existed keep following the tournament.
 */
export function themeLevels(cascade: ThemeCascade): unknown[] {
  const divisions = Array.isArray(cascade.divisions) ? cascade.divisions : cascade.divisions ? [cascade.divisions] : []
  const edition = asObject(cascade.edition)
  const frozen = isEditionBrandFrozen(edition.status, edition.settings)
    ? readEditionBrandingTheme(edition.settings)
    : null
  if (!frozen) return [cascade.tournament, cascade.edition, ...divisions]
  const snapshot = { theme: { images: { background: frozen.background } } }
  return [withoutLiveBackground(cascade.tournament), snapshot, cascade.edition, ...divisions]
}

/** Images only: colors are mapped separately; fonts, shape and effects belong to the base theme. */
function applyChrome(sources: ThemeSources, style: Record<string, string>) {
  let background: string | undefined
  let cover: string | undefined
  let banner: string | undefined
  for (const level of themeLevels(sources)) {
    const source = asObject(level)
    const portal = asObject(source.portal)
    const settings = asObject(source.settings)
    const theme = asObject(source.theme ?? portal.theme ?? settings.theme)
    const images = asObject(theme.images)
    background = pickUrl(images.background ?? settings.background) ?? background
    cover = pickUrl(images.cover ?? source.cover ?? source.banner) ?? cover
    banner = pickUrl(images.banner ?? source.banner) ?? banner
  }
  if (background) style["--site-background-image"] = `url(${background})`
  if (cover) style["--site-cover"] = `url(${cover})`
  if (banner) style["--site-banner"] = `url(${banner})`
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
