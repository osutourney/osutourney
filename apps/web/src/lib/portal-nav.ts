import type { EditionPortalDto, PortalPageDto } from "@osutourney/contracts"
import type { EditionModules } from "@/lib/edition-portal-theme"
import { isPortalRouteEnabled } from "@/lib/edition-portal-theme"

/** Detail templates are not top-level nav targets. */
const NAV_HIDDEN_SYSTEM_KEYS = new Set([
  "match_detail",
  "team_detail",
  "player_detail",
  "mappool_detail",
])

const SYSTEM_KEY_MODULE: Record<string, string> = {
  schedule: "schedule",
  brackets: "multiDivision",
  groups: "multiDivision",
  stats: "stats",
  screening: "screenings",
  matches: "matches",
  lobbies: "lobbies",
}

const SYSTEM_KEY_ROUTE: Record<string, string> = {
  home: "",
  free_agents: "free-agents",
  my_team: "my-team",
}

export function editionPortalPageHref(base: string, page: PortalPageDto): string {
  const slug = page.slug?.trim() || "home"
  const key = page.systemKey
  if (key === "home") return base
  if (key && key in SYSTEM_KEY_ROUTE) {
    const segment = SYSTEM_KEY_ROUTE[key]
    return segment ? `${base}/${segment}` : base
  }
  if (key && !NAV_HIDDEN_SYSTEM_KEYS.has(key)) {
    const segment = key.replace(/_/g, "-")
    const modulePath = `${base}/${segment}`
    if (
      [
        "staff",
        "teams",
        "schedule",
        "mappools",
        "rounds",
        "players",
        "standings",
        "brackets",
        "groups",
        "stats",
        "matches",
        "lobbies",
        "register",
        "screening",
        "free-agents",
      ].includes(segment)
    ) {
      return modulePath
    }
  }
  return `${base}/pages/${encodeURIComponent(slug)}`
}

export function portalNavPages(
  portal: EditionPortalDto | null | undefined,
  modules: EditionModules,
  preview: boolean,
): PortalPageDto[] {
  const all = portal?.pages ?? []
  const sorted = all.slice().sort((a, b) => a.order - b.order)
  const visible = preview ? sorted : sorted.filter((p) => p.published)
  return visible.filter((page) => {
    if (page.systemKey && NAV_HIDDEN_SYSTEM_KEYS.has(page.systemKey)) return false
    const modKey = page.systemKey ? SYSTEM_KEY_MODULE[page.systemKey] : undefined
    if (modKey && !isPortalRouteEnabled(modKey === "multiDivision" ? "brackets" : modKey, modules)) {
      return false
    }
    if (page.systemKey === "screening" && modKey) {
      return isPortalRouteEnabled("screenings", modules)
    }
    return true
  })
}