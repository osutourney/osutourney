import {
  IconBinaryTree,
  IconBrandDiscord,
  IconCalendar,
  IconChartBar,
  IconClipboardList,
  IconHeartHandshake,
  IconListCheck,
  IconListNumbers,
  IconPalette,
  IconSettings,
  IconShieldSearch,
  IconSitemap,
  IconSwords,
  IconTable,
  IconTicket,
  IconTournament,
  IconUser,
  IconUserSearch,
  IconUsersGroup,
  IconMap2,
  IconCalendarEvent,
} from "@tabler/icons-react"
import type { ComponentType } from "react"
import type { EditionSurface, EditionSurfaceKey } from "@/features/dashboard/edition-surfaces"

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
  screenings: IconShieldSearch,
  eligibility: IconListCheck,
  scheduling: IconCalendar,
  staff: IconUserSearch,
  discord: IconBrandDiscord,
  audit: IconClipboardList,
  portal: IconPalette,
  settings: IconSettings,
}

export type NavSection = { titleKey: string; items: NavItem[] }

/** Edition sidebar blocks: what is played, who plays, what is shown, how it is set up. */
const EDITION_NAV_GROUPS: { titleKey: string; keys: readonly EditionSurfaceKey[] }[] = [
  { titleKey: "nav.groupCompete", keys: ["matches", "bracket", "groups", "rounds", "divisions", "stats"] },
  { titleKey: "nav.groupPeople", keys: ["teams", "players", "screenings", "eligibility", "staff"] },
  { titleKey: "nav.groupContent", keys: ["mappools", "portal"] },
  { titleKey: "nav.groupSetup", keys: ["scheduling", "discord", "audit", "settings"] },
]

/** Same items as `editionNav`, split into sections; surfaces not listed fall in the last one. */
export function editionNavSections(
  editionBase: string,
  surfaces: readonly EditionSurface[],
): NavSection[] {
  const items = editionNav(editionBase, surfaces)
  const keyOf = new Map(items.map((item, i) => [item, surfaces[i]!.key]))
  const placed = new Set<NavItem>()
  const sections = EDITION_NAV_GROUPS.map(({ titleKey, keys }) => {
    const group = items.filter((item) => keys.includes(keyOf.get(item)!))
    group.forEach((item) => placed.add(item))
    return { titleKey, items: group }
  })
  const rest = items.filter((item) => !placed.has(item))
  if (rest.length) sections[sections.length - 1]!.items.push(...rest)
  return sections.filter((section) => section.items.length > 0)
}

/** Server context: tournaments, donations and support. */
export function communityNav(guildBase: string): NavItem[] {
  return [
    { href: `${guildBase}/tournaments`, labelKey: "nav.tournaments", icon: IconTournament },
    { href: `${guildBase}/billing`, labelKey: "nav.donations", icon: IconHeartHandshake },
    { href: `${guildBase}/tickets`, labelKey: "nav.tickets", icon: IconTicket },
  ]
}

/** Tournament context: branding, hub portal editor and its editions. */
export function tournamentNav(tourneyBase: string): NavItem[] {
  return [
    { href: `${tourneyBase}/branding`, labelKey: "nav.branding", icon: IconPalette },
    { href: `${tourneyBase}/pages`, labelKey: "nav.pages", icon: IconPalette },
    { href: `${tourneyBase}/editions`, labelKey: "nav.editions", icon: IconCalendarEvent, exact: true },
  ]
}

/** Edition context, from the surfaces the user may see. */
export function editionNav(editionBase: string, surfaces: readonly EditionSurface[]): NavItem[] {
  return surfaces.map((surface) => ({
    href: surface.key === "portal" ? `${editionBase}/pages` : `${editionBase}/${surface.segment}`,
    labelKey: surface.key === "portal" ? "nav.pages" : `nav.${surface.key}`,
    icon: SURFACE_ICONS[surface.key],
  }))
}
