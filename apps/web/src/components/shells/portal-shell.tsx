"use client"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  Text,
  SidebarBack,
  SidebarSection,
} from "@osutourney/ui"
import {
  IconCalendar,
  IconCalendarWeek,
  IconCalendarEvent,
  IconChartBar,
  IconDoor,
  IconFileText,
  IconHome,
  IconLayoutGrid,
  IconListDetails,
  IconListNumbers,
  IconMap2,
  IconShirt,
  IconSwords,
  IconTrophy,
  IconUser,
  IconUserSearch,
  IconUsers,
} from "@tabler/icons-react"
import { usePathname } from "next/navigation"
import type { CSSProperties, ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"
import { EntityThumb } from "@/components/entity-thumb"
import { editionTeamFormation } from '@osutourney/rules/edition-registration';
import { statusLabelKey } from '@osutourney/rules/status-tone';
import { PrefetchLink } from "@/components/prefetch-link"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import { ShellPoweredBy } from "@/components/shells/shell-powered-by"
import { ShellSidebarAccount } from "@/components/shells/shell-sidebar-account"
import { NavUser } from "@/components/shells/nav-user"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useUiPortalHost } from "@/hooks/use-ui-portal-host"
import { editionModules, editionThemeStyle } from "@/lib/edition-portal-theme"
import type { SitePageDto } from '@osutourney/contracts/site-pages';
import { listSiteEditionPages } from "@/features/site/api"
import { listTeamDrafts } from "@/features/team-draft/api"
import { editionNavItems } from "@/lib/site-nav"
import type { ThemeSources } from "@/lib/site-theme"
import { withPortalPreview } from "@/lib/portal-preview"
import type { SidebarLink, SidebarMenuGroup } from "@/lib/sidebar-sheet"
import { groupSiteNav } from "@osutourney/rules/site-nav-groups"
import "./shell.css"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

function editionPace(edition: Record<string, unknown> | null | undefined): string {
  const { structure } = readStoredEditionSettings(edition?.settings)
  return structure?.pace === "live" ? "live" : "scheduled"
}

function portalPageIcon(systemKey: string | undefined | null) {
  switch (systemKey) {
    case "home":
      return IconHome
    case "schedule":
    case "matches":
      return IconSwords
    case "events":
      return IconCalendarEvent
    case "rounds":
      return IconListDetails
    case "standings":
      return IconListNumbers
    case "brackets":
      return IconTrophy
    case "groups":
      return IconLayoutGrid
    case "draft":
    case "teams":
    case "free_agents":
      return IconUsers
    case "players":
      return IconUser
    case "staff":
      return IconUserSearch
    case "mappools":
      return IconMap2
    case "stats":
      return IconChartBar
    case "lobbies":
      return IconDoor
    default:
      return IconFileText
  }
}

const ACCENTS = ["sky", "violet", "rose", "amber", "teal"]
const accentOf = (color: string | undefined) => (color && ACCENTS.includes(color) ? color : undefined)

/** A link of the public menu: theme accent by name, any other CSS colour as written. */
function PortalMenuLink({
  link,
  systemKey,
  active,
  preview,
}: {
  link: SidebarLink
  systemKey: string | null | undefined
  active: boolean
  preview: boolean
}) {
  const Icon = portalPageIcon(systemKey)
  const accent = accentOf(link.color)
  const external = /^https?:/.test(link.href)
  return (
    <SidebarMenuItem
      data-accent={accent}
      data-hue={!accent && link.color ? "" : undefined}
      style={!accent && link.color ? ({ "--hue": link.color } as CSSProperties) : undefined}
    >
      <SidebarMenuButton
        isActive={active}
        tooltip={link.label}
        render={
          external ? (
            <a href={link.href} target="_blank" rel="noreferrer" />
          ) : (
            <PrefetchLink href={withPortalPreview(link.href, preview)} />
          )
        }
      >
        {link.icon ? (
          // Drawn by bbxlang from an icon name, never from the sheet's own markup.
          <span className="app-sidebar__glyph" aria-hidden dangerouslySetInnerHTML={{ __html: link.icon }} />
        ) : (
          <Icon />
        )}
        <span>{link.label}</span>
      </SidebarMenuButton>
      {link.badge ? <SidebarMenuBadge>{link.badge}</SidebarMenuBadge> : null}
    </SidebarMenuItem>
  )
}

export function PortalShell({
  lng,
  tournamentId,
  editionId,
  editionName,
  tournamentName: tournamentNameProp,
  tournamentIcon: tournamentIconProp,
  edition,
  editions = [],
  themeSources,
  preview = false,
  initialPages,
  menu,
  children,
}: {
  lng: string
  tournamentId: string
  editionId: string
  editionName?: string
  tournamentName?: string
  tournamentIcon?: string | null
  edition?: Record<string, unknown> | null
  /** Sibling editions of the tournament: rendered as the sidebar "Editions" group. */
  editions?: Record<string, unknown>[]
  themeSources?: ThemeSources
  preview?: boolean
  /** Published pages the server already read for the navigation. */
  initialPages?: SitePageDto[] | null
  /** Menu of the sidebar sheet, when the server could read it. */
  menu?: SidebarMenuGroup[] | null
  children: ReactNode
}) {
  const pathname = usePathname()
  const { t } = useSiteI18n(lng)
  const { user } = useAuth()
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  const myTeamBase = `${base}/my-team`
  const siteHome = `/${lng}`
  const tourneyHref = `/${lng}/tournaments/${tournamentId}`
  const modules = useMemo(() => editionModules(edition), [edition])
  const themeStyle = useMemo(
    () => editionThemeStyle(themeSources ?? edition) as CSSProperties,
    [themeSources, edition],
  )
  const portalHost = useUiPortalHost()
  const pace = useMemo(() => editionPace(edition), [edition])
  const isLivePace = pace === "live"
  const customPages = useQuery({
    queryKey: ["site-edition-pages", editionId],
    queryFn: () => listSiteEditionPages(editionId),
    initialData: initialPages ?? undefined,
    staleTime: 60_000,
  })
  const drafts = useQuery({
    queryKey: ["team-drafts", "site", editionId],
    queryFn: () => listTeamDrafts("site", editionId),
    enabled: edition != null && editionTeamFormation(edition) === "staff",
    staleTime: 60_000,
  })
  const hasDraft = (drafts.data?.length ?? 0) > 0
  const navItems = useMemo(
    () => editionNavItems(base, modules, customPages.data ?? [], hasDraft),
    [base, modules, customPages.data, hasDraft],
  )

  const editionTournamentName = () => {
    if (typeof edition?.tournament_name === "string") return edition.tournament_name
    if (typeof edition?.tournamentName === "string") return edition.tournamentName
    return t("tournaments.title")
  }
  const tournamentName = tournamentNameProp || editionTournamentName()
  const editionIcon =
    tournamentIconProp ||
    (typeof edition?.icon === "string" && edition.icon) ||
    (typeof edition?.tournament_icon === "string" && edition.tournament_icon) ||
    null

  const editionStatus =
    typeof edition?.status === "string" && edition.status.trim() ? edition.status : null
  const editionStatusKey = statusLabelKey("edition", editionStatus)

  const myTeamItems = user
    ? [
        {
          href: myTeamBase,
          label: t("edition.myTeamOverview"),
          icon: IconShirt,
          exact: true,
        },
        ...(isLivePace
          ? []
          : [
              {
                href: `${myTeamBase}/availability`,
                label: t("nav.availability"),
                icon: IconCalendarWeek,
              },
              {
                href: `${myTeamBase}/scheduling`,
                label: t("dashboard:nav.scheduling"),
                icon: IconCalendar,
              },
            ]),
      ]
    : []

  const linkActive = (href: string, exact?: boolean) =>
    exact
      ? pathname === href || pathname === `${href}/`
      : pathname === href || pathname.startsWith(`${href}/`)

  // Without a sheet of its own the menu is the site's sections, grouped like the sheet context.
  const keyByHref = new Map(navItems.map((item) => [item.href, item.kind === "static" ? item.key : null]))
  const sidebarGroups: SidebarMenuGroup[] =
    menu ??
    groupSiteNav(
      navItems.map((item) => ({
        key: item.key,
        href: item.href,
        label: item.kind === "static" ? t(item.labelKey) : item.title,
      })),
    ).map((group) => ({ label: t(group.labelKey), links: group.links }))

  return (
    <SidebarProvider>
      <div ref={portalHost} className="dash-shell dash-shell--sidebar portal-shell" style={themeStyle}>
        <div className="portal-shell__backdrop" aria-hidden />
        <Sidebar collapsible="icon" variant="inset">
          <SidebarHeader>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  size="lg"
                  tooltip={t("common:brand")}
                  render={<PrefetchLink href={siteHome} />}
                >
                  <span className="app-sidebar__logo">
                    <IconTrophy className="icon" />
                  </span>
                  <span className="app-sidebar__brand-name">{t("common:brand")}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
            <SidebarSeparator className="app-sidebar__separator" />
            <SidebarBack label={t("tournaments.backToHub")} render={<PrefetchLink href={tourneyHref} />} />
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  size="lg"
                  isActive={pathname === base || pathname === `${base}/`}
                  render={<PrefetchLink href={withPortalPreview(base, preview)} />}
                  tooltip={editionName ?? tournamentName}
                >
                  <EntityThumb
                    kind="icon"
                    src={editionIcon ?? undefined}
                    name={tournamentName}
                    className="tournament-hub-shell__thumb"
                  />
                  <span className="guild-switcher__text">
                    <span className="guild-switcher__name">{tournamentName}</span>
                    <span className="workspace-app-shell__subtitle">
                      {editionName ?? t("edition.portal")}
                    </span>
                  </span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>
          <SidebarContent>
            {editions.length > 0 ? (
              <SidebarSection accent="amber" label={t("tournaments.editionsTitle")} storageKey="portal.editionsTitle">
                <SidebarMenu>
                  {editions.map((row) => {
                    const id = String(row.id)
                    const href = `/${lng}/tournaments/${tournamentId}/editions/${id}`
                    return (
                      <SidebarMenuItem key={id}>
                        <SidebarMenuButton
                          isActive={id === editionId}
                          tooltip={labelOf(row)}
                          render={<PrefetchLink href={href} />}
                        >
                          <IconTrophy />
                          <span>{labelOf(row)}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarSection>
            ) : null}

            {sidebarGroups.map((group, index) => {
              const links = (
                <SidebarMenu>
                  {group.links.map((link) => (
                    <PortalMenuLink
                      key={`${link.href}:${link.label}`}
                      link={link}
                      systemKey={keyByHref.get(link.href)}
                      active={linkActive(link.href, link.href === base)}
                      preview={preview}
                    />
                  ))}
                </SidebarMenu>
              )
              return group.label ? (
                <SidebarSection
                  key={group.label}
                  label={group.label}
                  storageKey={`portal.${group.label}`}
                  active={group.links.some((link) => linkActive(link.href, link.href === base))}
                  accent={accentOf(group.links[0]?.color)}
                >
                  {links}
                </SidebarSection>
              ) : (
                <SidebarGroup key={index}>{links}</SidebarGroup>
              )
            })}

            {myTeamItems.length > 0 ? (
              <SidebarSection accent="teal" label={t("edition.myTeam")} storageKey="portal.myTeam">
                <SidebarMenu>
                  {myTeamItems.map(({ href, label, icon: Icon, exact }) => {
                    const link = withPortalPreview(href, preview)
                    const active = linkActive(href, exact)
                    return (
                      <SidebarMenuItem key={href}>
                        <SidebarMenuButton
                          isActive={active}
                          tooltip={label}
                          render={<PrefetchLink href={link} />}
                        >
                          <Icon />
                          <span>{label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarSection>
            ) : null}
          </SidebarContent>
          <SidebarFooter>
            <ShellPoweredBy lng={lng} />
            <ShellSidebarAccount />
          </SidebarFooter>
          <SidebarRail />
        </Sidebar>
        <SidebarInset className="dash-shell__inset">
          <header className="dash-shell__topbar dashboard-shell__header portal-shell__header">
            <div className="dashboard-shell__header-inner portal-shell__header-inner">
              <SidebarTrigger />
              <div className="portal-shell__header-meta">
                <Text className="portal-shell__header-title">
                  {editionName ?? t("edition.portal")}
                </Text>
                {editionStatus ? (
                  <StatusChip
                    kind="edition"
                    status={editionStatus}
                    label={editionStatusKey ? t(editionStatusKey) : undefined}
                  />
                ) : null}
                {preview ? (
                  <Text muted className="portal-shell__header-preview">
                    {t("edition.previewMode")}
                  </Text>
                ) : null}
              </div>
              {user ? (
                <span className="portal-shell__header-user">
                  <NavUser side="bottom" />
                </span>
              ) : null}
            </div>
          </header>
          <div className="dash-shell__content dashboard-shell__body">{children}</div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  )
}