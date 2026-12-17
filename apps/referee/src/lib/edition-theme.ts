import {
  asRecord,
  pickThemeColors,
  SITE_THEME_COLOR_KEYS,
  type SiteThemeColors,
} from "@osutourney/contracts"
import type { CSSProperties } from "react"

type Bag = Record<string, unknown>

export type EditionThemeSources = {
  tournament?: unknown
  edition?: unknown
}

/** Legacy flat portal colors and the grouped palette are both accepted. */
function resolveThemeColors(theme: unknown): SiteThemeColors {
  const source = asRecord(theme) as Bag
  const grouped = asRecord(source.colors) as Bag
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
    const source = asRecord(level) as Bag
    const portal = asRecord(source.portal) as Bag
    const settings = asRecord(source.settings) as Bag
    const theme = source.theme ?? portal.theme ?? settings.theme
    const palette = mergeLayer(
      resolveThemeColors({ colors: settings.colors }),
      resolveThemeColors({ colors: source.colors }),
    )
    return mergeLayer(mergeLayer(acc, palette), resolveThemeColors(theme))
  }, {})
}

function hasThemeColors(colors: SiteThemeColors | null | undefined): boolean {
  return Boolean(
    colors && Object.values(colors).some((value) => typeof value === "string" && value.trim()),
  )
}

function hexChannel(hex: string): number | null {
  const raw = hex.trim().replace(/^#/, "")
  if (!/^[0-9a-fA-F]{6}$/.test(raw) && !/^[0-9a-fA-F]{3}$/.test(raw)) return null
  const full =
    raw.length === 3 ? raw.split("").map((ch) => `${ch}${ch}`).join("") : raw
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

function onSolidColor(background: string, light = "#F5F5F7", dark = "#0B1220"): string {
  return hexRelativeLuminance(background) > 0.45 ? dark : light
}

/**
 * Soft brand remap for referee chrome (same cascade as dashboard: tournament → edition).
 * Viewer `colors` from `GET /dashboard/editions/:id` already resolve the live/frozen palette.
 */
export function editionThemeStyle(sources: EditionThemeSources): CSSProperties {
  const colors = collectThemes([sources.tournament, sources.edition])
  const style: Record<string, string> = {}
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
  style["--card"] = `color-mix(in oklab, ${surface} 88%, ${background} 12%)`
  style["--card-foreground"] = text
  style["--popover"] = `color-mix(in oklab, ${surface} 88%, ${background} 12%)`
  style["--popover-foreground"] = text
  style["--surface"] = surface
  style["--muted"] = secondary
  style["--muted-foreground"] = muted
  style["--border"] = border
  style["--input"] = border
  style["--ring"] = primary
  style["--link"] = link
  style["--sidebar"] =
    colors.sidebar ?? `color-mix(in oklab, ${background} 90%, ${primary} 10%)`
  if (colors.heading) style["--heading-color"] = colors.heading
  if (colors.success) style["--success"] = colors.success
  if (colors.warning) style["--warning"] = colors.warning
  if (colors.danger) style["--destructive"] = colors.danger
  style["--sidebar-foreground"] = text
  style["--sidebar-primary"] = primary
  style["--sidebar-primary-foreground"] = onPrimary
  style["--sidebar-accent"] = `color-mix(in oklab, ${primary} 16%, ${background} 84%)`
  style["--sidebar-accent-foreground"] = text
  style["--sidebar-border"] = `color-mix(in oklab, ${border} 82%, ${primary} 18%)`
  style["--sidebar-ring"] = primary
  style["--scrollbar-thumb"] = `color-mix(in oklch, ${primary} 55%, transparent)`
  style["--scrollbar-thumb-hover"] = `color-mix(in oklch, ${primary} 72%, transparent)`
  style["--scrollbar-thumb-active"] = `color-mix(in oklch, ${primary} 88%, ${text} 6%)`
  style["--scrollbar-track"] = `color-mix(in oklch, ${secondary} 40%, transparent)`
  style.accentColor = primary
  style.backgroundColor = background
  style.color = text

  return style as CSSProperties
}
