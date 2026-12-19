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
import type { EditionSurface, EditionSurfaceKey } from "@/lib/edition-surfaces"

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
