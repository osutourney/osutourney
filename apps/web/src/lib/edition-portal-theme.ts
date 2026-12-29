import {
  resolveEditionModules,
  type EditionModuleKey,
  type EditionModules,
} from '@osutourney/contracts/edition-modules';
import {
  siteThemeStyle,
  type ThemeSources,
} from "@/lib/site-theme"

/** One module model shared by settings, dashboard, portal and the bbx context. */
export type { EditionModules } from '@osutourney/contracts/edition-modules';
export { isPortalRouteEnabled } from '@osutourney/contracts/edition-modules';
export const editionModules = resolveEditionModules

function asObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return {}
}

const DASHBOARD_ROUTE_MODULES: Record<string, EditionModuleKey> = {
  stats: "stats",
  screenings: "screenings",
  divisions: "multiDivision",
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
