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
import { IconFileText, IconHome, IconTrophy } from "@tabler/icons-react"
import { PrefetchLink } from "@/components/prefetch-link"
import { usePathname } from "next/navigation"
import type { CSSProperties, ReactNode } from "react"
import { useMemo } from "react"
import { EntityThumb } from "@/components/entity-thumb"
import { ShellPoweredBy } from "@/components/shells/shell-powered-by"
import { ShellSidebarAccount } from "@/components/shells/shell-sidebar-account"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useUiPortalHost } from "@/hooks/use-ui-portal-host"
import { editionThemeStyle } from "@/lib/edition-portal-theme"
import type { ThemeSources } from "@/lib/site-theme"
import { labelOf } from "@/components/resource-list"
import "./shell.css"

type HubEdition = Record<string, unknown>

export function TournamentHubShell({
  lng,
  tournamentId,
  tournamentName,
  tournamentIcon,
  editions,
  pages = [],
  themeSource,
  children,
}: {
  lng: string
  tournamentId: string
  tournamentName?: string
  tournamentIcon?: string | null
  editions: HubEdition[]
  /** Published custom pages, for the nav. */
  pages?: ReadonlyArray<{ key: string; href: string; title: string }>
  /** Tournament/edition cascade used for portal theme tokens. */
  themeSource?: Record<string, unknown> | ThemeSources | null
  children: ReactNode
}) {
  const pathname = usePathname()
  const { t, lng: language } = useSiteI18n(lng)
  const homeHref = `/${lng}/tournaments/${tournamentId}`
  const siteHome = `/${lng}`
  const themeStyle = useMemo(
    () => editionThemeStyle(themeSource) as CSSProperties,
    [themeSource],
  )
  const portalHost = useUiPortalHost()

  // Edition routes: `PortalShell` renders ONE unified sidebar (Editions group + "This
  // edition" modules, fed by the edition layout). The hub stays mounted as a chrome-less
  // wrapper so the tournament theme scope and hub class still apply, without a second
  // sidebar stacked next to the portal's.
  if (pathname.includes("/editions/")) {
    return (
      <div className="tournament-hub tournament-hub--embedded" lang={language} style={themeStyle}>
        {children}
      </div>
    )
  }

  return (
    <SidebarProvider>
      <div
        ref={portalHost}
        lang={language}
        className="dash-shell dash-shell--sidebar portal-shell tournament-hub"
        style={themeStyle}
      >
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
                  size="lg"
                  isActive={pathname === homeHref}
                  render={<PrefetchLink href={homeHref} />}
                  tooltip={tournamentName ?? t("tournaments.title")}
                >
                  <EntityThumb
                    kind="icon"
                    src={tournamentIcon ?? undefined}
                    name={tournamentName ?? "T"}
                    className="tournament-hub-shell__thumb"
                  />
                  <span>{tournamentName ?? t("tournaments.title")}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>{t("tournaments.hubNav")}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      isActive={pathname === homeHref}
                      tooltip={t("tournaments.overview")}
                      render={<PrefetchLink href={homeHref} />}
                    >
                      <IconHome />
                      <span>{t("tournaments.overview")}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  {pages.map((page) => (
                    <SidebarMenuItem key={page.key}>
                      <SidebarMenuButton
                        isActive={pathname === page.href}
                        tooltip={page.title}
                        render={<PrefetchLink href={page.href} />}
                      >
                        <IconFileText />
                        <span>{page.title}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel>{t("tournaments.editionsTitle")}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {editions.length === 0 ? (
                    <SidebarMenuItem>
                      <SidebarMenuButton disabled tooltip={t("tournaments.editionsEmpty")}>
                        <IconTrophy />
                        <span>{t("tournaments.editionsEmpty")}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ) : (
                    editions.map((edition) => {
                      const id = String(edition.id)
                      const href = `/${lng}/tournaments/${tournamentId}/editions/${id}`
                      const active = pathname === href || pathname.startsWith(`${href}/`)
                      return (
                        <SidebarMenuItem key={id}>
                          <SidebarMenuButton
                            isActive={active}
                            tooltip={labelOf(edition)}
                            render={<PrefetchLink href={href} />}
                          >
                            <IconTrophy />
                            <span>{labelOf(edition)}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      )
                    })
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <ShellPoweredBy lng={lng} />
            <ShellSidebarAccount />
          </SidebarFooter>
          <SidebarRail />
        </Sidebar>
        <SidebarInset className="dash-shell__inset">
          <header className="dash-shell__topbar dashboard-shell__header">
            <div className="dashboard-shell__header-inner">
              <SidebarTrigger />
              <Text muted>{tournamentName ?? t("tournaments.title")}</Text>
            </div>
          </header>
          <div className="dash-shell__content dashboard-shell__body">{children}</div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  )
}
