import type { SitePageDto } from "@osutourney/contracts"
import type { EditionModules } from "@/lib/edition-portal-theme"
import { isPortalRouteEnabled } from "@/lib/edition-portal-theme"

/** Static edition sections, in nav order. `module` maps to the edition's module switches. */
const STATIC_SECTIONS = [
  { key: "home", segment: "", labelKey: "edition.overview" },
  { key: "schedule", segment: "schedule", labelKey: "edition.schedule", module: "schedule" },
  { key: "lobbies", segment: "lobbies", labelKey: "edition.lobbies", module: "lobbies" },
  { key: "rounds", segment: "rounds", labelKey: "edition.rounds" },
  { key: "standings", segment: "standings", labelKey: "edition.standings" },
  { key: "brackets", segment: "brackets", labelKey: "edition.brackets", module: "brackets" },
  { key: "groups", segment: "groups", labelKey: "edition.groups", module: "brackets" },
  { key: "teams", segment: "teams", labelKey: "edition.teams" },
  { key: "players", segment: "players", labelKey: "edition.players" },
  { key: "staff", segment: "staff", labelKey: "dashboard:nav.staff" },
  { key: "mappools", segment: "mappools", labelKey: "dashboard:nav.mappools" },
  { key: "stats", segment: "stats", labelKey: "edition.stats", module: "stats" },
  { key: "free_agents", segment: "free-agents", labelKey: "edition.freeAgents" },
] as const

export type SiteNavItem =
  | { kind: "static"; key: string; href: string; labelKey: string }
  | { kind: "custom"; key: string; href: string; title: string }

/** Public edition nav: the static sections that are enabled, then the published custom pages. */
export function editionNavItems(
  base: string,
  modules: EditionModules,
  customPages: readonly SitePageDto[],
): SiteNavItem[] {
  const sections: SiteNavItem[] = STATIC_SECTIONS
    .filter((section) => !("module" in section) || isPortalRouteEnabled(section.module, modules))
    .map((section) => ({
      kind: "static",
      key: section.key,
      href: section.segment ? `${base}/${section.segment}` : base,
      labelKey: section.labelKey,
    }))
  const custom: SiteNavItem[] = customPages
    .filter((page) => !page.viewKey && page.published)
    .map((page) => ({
      kind: "custom",
      key: `page:${page.slug}`,
      href: `${base}/pages/${encodeURIComponent(page.slug)}`,
      title: page.title,
    }))
  return [...sections, ...custom]
}
