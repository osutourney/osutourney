import {
  DEFAULT_MODULE_VISIBILITY,
  EDITION_MODULE_KEYS,
  type EditionModuleKey,
} from "@/features/settings/config"
import {
  dashboardThemeStyle,
  siteThemeStyle,
  type ThemeSources,
} from "@/lib/site-theme"

/** One module model shared by settings, dashboard and portal. */
export type EditionModules = Record<EditionModuleKey, boolean>

const DEFAULT_MODULES: EditionModules = { ...DEFAULT_MODULE_VISIBILITY }

function asObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return {}
}

/**
 * Resolve module flags from every place the app has stored them.
 * Canonical tournament/edition settings win over legacy portal-theme flags, so
 * a module disabled in Settings cannot be re-enabled by the portal editor.
 */
export function editionModules(edition: Record<string, unknown> | null | undefined): EditionModules {
  const settings = asObject(edition?.settings)
  const portal = asObject(edition?.portal)
  const theme = asObject(portal.theme)
  const themeSettings = asObject(theme.settings)
  const tournament = asObject(edition?.tournament)
  const tournamentSettings = asObject(tournament.settings)
  const merged: EditionModules = { ...DEFAULT_MODULES }
  const candidateBags = [
    asObject(settings.modules),
    asObject(tournamentSettings.modules),
    asObject(themeSettings.modules),
  ]

  for (const key of EDITION_MODULE_KEYS) {
    for (const bag of candidateBags) {
      const candidate = bag[key]
      if (typeof candidate === "boolean") {
        merged[key] = candidate
        break
      }
    }
  }
  return merged
}

export function portalBlockModule(type: string): EditionModuleKey | null {
  if (type === "embed_schedule") return "schedule"
  if (type === "embed_standings") return "stats"
  return null
}

export function hiddenPortalBlockTypes(modules: EditionModules): string[] {
  return ["embed_schedule", "embed_standings", "embed_mappool"].filter((type) => {
    const key = portalBlockModule(type)
    return key ? !modules[key] : false
  })
}

const PORTAL_ROUTE_MODULES: Record<string, EditionModuleKey> = {
  schedule: "schedule",
  brackets: "multiDivision",
  groups: "multiDivision",
  stats: "stats",
  screenings: "screenings",
}

const DASHBOARD_ROUTE_MODULES: Record<string, EditionModuleKey> = {
  stats: "stats",
  screenings: "screenings",
  divisions: "multiDivision",
}

export function isPortalRouteEnabled(key: string, modules: EditionModules): boolean {
  const moduleKey = PORTAL_ROUTE_MODULES[key]
  return moduleKey ? modules[moduleKey] !== false : true
}

export function isDashboardRouteEnabled(key: string, modules: EditionModules): boolean {
  const moduleKey = DASHBOARD_ROUTE_MODULES[key]
  return moduleKey ? modules[moduleKey] !== false : true
}

function resolveThemeSources(
  editionOrSources: Record<string, unknown> | null | undefined | ThemeSources,
): ThemeSources {
  return isThemeSources(editionOrSources)
    ? editionOrSources
    : { edition: editionOrSources }
}

function withEditionBackdrop(
  sources: ThemeSources,
  style: Record<string, string>,
): Record<string, string> {
  const edition = asObject(sources.edition)
  const portal = asObject(edition.portal)
  const theme = asObject(portal.theme)
  const primary = style["--primary"]
  if (!primary) {
    const colors = asObject(edition.colors)
    const fallback =
      pickColor(colors, ["primary", "primaryColor", "accent"]) ??
      pickColor(theme, ["primaryColor", "primary", "accent"])
    if (fallback) {
      style["--primary"] = fallback
      style["--sidebar-primary"] = fallback
    }
  }
  const backdrop =
    typeof edition.banner === "string"
      ? edition.banner
      : typeof edition.cover === "string"
        ? edition.cover
        : null
  if (backdrop) style["--portal-backdrop"] = `url(${backdrop})`
  return style
}

/**
 * Full brand remap for public portal / hub. Callers may pass an edition alone
 * (legacy) or the explicit cascade sources.
 */
export function editionThemeStyle(
  editionOrSources: Record<string, unknown> | null | undefined | ThemeSources,
): Record<string, string> {
  const sources = resolveThemeSources(editionOrSources)
  return withEditionBackdrop(sources, siteThemeStyle(sources) as Record<string, string>)
}

/**
 * Softer brand remap for dashboard ops chrome (custom theme, not platform mix).
 */
export function dashboardEditionThemeStyle(
  editionOrSources: Record<string, unknown> | null | undefined | ThemeSources,
): Record<string, string> {
  const sources = resolveThemeSources(editionOrSources)
  return withEditionBackdrop(sources, dashboardThemeStyle(sources) as Record<string, string>)
}

function isThemeSources(value: unknown): value is ThemeSources {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false
  const keys = Object.keys(value)
  return ["tournament", "edition", "divisions"].some((key) => keys.includes(key))
}

function pickColor(bag: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const v = bag[key]
    if (typeof v === "string" && v.trim()) return v.trim()
  }
  return undefined
}
