import {
  IconBinaryTree,
  IconBrandDiscord,
  IconCalendar,
  IconChartBar,
  IconClipboardList,
  IconListCheck,
  IconListNumbers,
  IconLicense,
  IconPalette,
  IconSettings,
  IconShieldSearch,
  IconSitemap,
  IconSwords,
  IconTable,
  IconTicket,
  IconUser,
  IconUserSearch,
  IconUsersGroup,
  IconMap2,
  IconCalendarEvent,
  IconCalendarStar,
 IconLayoutDashboard,
} from "@tabler/icons-react"
import type { ComponentType } from "react"
import type { EditionSurface, EditionSurfaceKey } from "@/lib/dashboard-surfaces"

export type NavItem = {
  href: string
  /** Key in the `dashboard` i18n namespace. */
  labelKey: string
  icon: ComponentType<{ className?: string }>
  /** Only active on the exact href (otherwise any nested route). */
  exact?: boolean
}

const SURFACE_ICONS: Record<EditionSurfaceKey, NavItem["icon"]> = {
  matches: IconSwords,
  bracket: IconBinaryTree,
  groups: IconTable,
  stats: IconChartBar,
  rounds: IconListNumbers,
  divisions: IconSitemap,
  teams: IconUsersGroup,
  players: IconUser,
  mappools: IconMap2,
  events: IconCalendarStar,
  screenings: IconShieldSearch,
  eligibility: IconListCheck,
  scheduling: IconCalendar,
  staff: IconUserSearch,
  discord: IconBrandDiscord,
  audit: IconClipboardList,
  portal: IconPalette,
  settings: IconSettings,
}

/** `accent` is the section's hue: its menu, page kickers and markers share it. */
export type NavSection = { titleKey: string; accent: string; items: NavItem[] }

/** Edition sidebar blocks: what is played, who plays, what is shown, how it is set up. */
const EDITION_NAV_GROUPS: { titleKey: string; accent: string; keys: readonly EditionSurfaceKey[] }[] = [
  { titleKey: "nav.groupCompete", accent: "sky", keys: ["matches", "bracket", "groups", "rounds", "divisions", "stats"] },
  { titleKey: "nav.groupPeople", accent: "violet", keys: ["teams", "players", "screenings", "eligibility", "staff"] },
  { titleKey: "nav.groupContent", accent: "rose", keys: ["mappools", "events", "portal"] },
  { titleKey: "nav.groupSetup", accent: "amber", keys: ["scheduling", "discord", "audit", "settings"] },
]

/** Same items as `editionNav`, split into sections; surfaces not listed fall in the last one. */
export function editionNavSections(
  editionBase: string,
  surfaces: readonly EditionSurface[],
): NavSection[] {
  const items = editionNav(editionBase, surfaces)
  const keyOf = new Map(items.map((item, i) => [item, surfaces[i]!.key]))
  const placed = new Set<NavItem>()
  const sections = EDITION_NAV_GROUPS.map(({ titleKey, accent, keys }) => {
    const group = items.filter((item) => keys.includes(keyOf.get(item)!))
    group.forEach((item) => placed.add(item))
    return { titleKey, accent, items: group }
  })
  const rest = items.filter((item) => !placed.has(item))
  if (rest.length) sections[sections.length - 1]!.items.push(...rest)
  return sections.filter((section) => section.items.length > 0)
}

/** Tournament context: branding, hub portal editor and its editions. */
export function tournamentNav(tourneyBase: string, hasGuild: boolean): NavItem[] {
  return [
    { href: tourneyBase, labelKey: "nav.editions", icon: IconCalendarEvent, exact: true },
    { href: `${tourneyBase}/branding`, labelKey: "nav.branding", icon: IconPalette },
    { href: `${tourneyBase}/pages`, labelKey: "nav.pages", icon: IconPalette },
    { href: `${tourneyBase}/license`, labelKey: "nav.license", icon: IconLicense },
    // Support tickets belong to the Discord server of the tournament.
    ...(hasGuild ? [{ href: `${tourneyBase}/tickets`, labelKey: "nav.tickets", icon: IconTicket }] : []),
  ]
}

/** The host's overview, above the surfaces. */
export function overviewNav(editionBase: string): NavItem {
  return { href: editionBase, labelKey: "nav.overview", icon: IconLayoutDashboard, exact: true }
}

/** Edition context, from the surfaces the user may see. */
export function editionNav(editionBase: string, surfaces: readonly EditionSurface[]): NavItem[] {
  return surfaces.map((surface) => ({
    href: `${editionBase}/${surface.segment}`,
    labelKey: surface.labelKey ?? (surface.key === "portal" ? "nav.pages" : `nav.${surface.key}`),
    icon: SURFACE_ICONS[surface.key],
  }))
}

/** The sidebar section a surface belongs to; unlisted ones fall in the last. */
export function sectionOfSurface(key: EditionSurfaceKey) {
  return EDITION_NAV_GROUPS.find((group) => group.keys.includes(key)) ?? EDITION_NAV_GROUPS.at(-1)!
}
