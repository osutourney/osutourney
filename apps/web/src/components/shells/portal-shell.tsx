"use client"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  Text,
} from "@osutourney/ui"
import {
  IconArrowLeft,
  IconCalendar,
  IconCalendarWeek,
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
import { editionTeamFormation } from '@osutourney/contracts/edition-registration';
import { statusLabelKey } from '@osutourney/contracts/status-tone';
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
import "./shell.css"

function editionPace(edition: Record<string, unknown> | null | undefined): string {
  const settings =
    edition?.settings && typeof edition.settings === "object" && !Array.isArray(edition.settings)
      ? (edition.settings as Record<string, unknown>)
      : {}
  const structure =
    settings.structure && typeof settings.structure === "object" && !Array.isArray(settings.structure)
      ? (settings.structure as Record<string, unknown>)
      : {}
  return structure.pace === "live" ? "live" : "scheduled"
}

function portalPageIcon(systemKey: string | undefined | null) {
  switch (systemKey) {
    case "home":
      return IconHome
    case "schedule":
    case "matches":
      return IconSwords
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

  const tournamentName =
    tournamentNameProp ||
    (typeof edition?.tournament_name === "string"
      ? edition.tournament_name
      : typeof edition?.tournamentName === "string"
        ? edition.tournamentName
        : t("tournaments.title"))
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
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  size="sm"
                  tooltip={t("tournaments.backToHub")}
                  render={<PrefetchLink href={tourneyHref} />}
                >
                  <IconArrowLeft />
                  <span>{t("tournaments.backToHub")}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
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
              <SidebarGroup>
                <SidebarGroupLabel>{t("tournaments.editionsTitle")}</SidebarGroupLabel>
                <SidebarGroupContent>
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
                </SidebarGroupContent>
              </SidebarGroup>
            ) : null}

            <SidebarGroup>
              <SidebarGroupLabel>{t("edition.thisEdition")}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {navItems.map((item) => {
                    const link = withPortalPreview(item.href, preview)
                    const label = item.kind === "static" ? t(item.labelKey) : item.title
                    const active = linkActive(item.href, item.key === "home")
                    const Icon = portalPageIcon(item.kind === "static" ? item.key : null)
                    return (
                      <SidebarMenuItem key={item.key}>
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
              </SidebarGroupContent>
            </SidebarGroup>

            {myTeamItems.length > 0 ? (
              <SidebarGroup>
                <SidebarGroupLabel>{t("edition.myTeam")}</SidebarGroupLabel>
                <SidebarGroupContent>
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
                </SidebarGroupContent>
              </SidebarGroup>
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