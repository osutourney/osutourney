"use client"

import { NavUser } from "@/components/shells/nav-user"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarBack,
  SidebarRail,
  SidebarSection,
  SidebarSeparator,
  SidebarTrigger,
  Text,
} from "@osutourney/ui"
import {
  IconCalendarWeek,
  IconChartBar,
  IconSettings,
  IconTrophy,
} from "@tabler/icons-react"
import { PrefetchLink } from "@/components/prefetch-link"
import type { ReactNode } from "react"
import "./shell.css"

export type WorkspaceSection = "scores" | "availability" | "settings"

const NAV: {
  id: WorkspaceSection
  labelKey: string
  icon: typeof IconChartBar
}[] = [
  { id: "scores", labelKey: "dashboard:sheets.sectionScores", icon: IconChartBar },
  { id: "availability", labelKey: "nav.availability", icon: IconCalendarWeek },
  { id: "settings", labelKey: "nav.settings", icon: IconSettings },
]

export function WorkspaceAppShell({
  lng,
  workspaceName,
  workspaceSubtitle,
  listHref,
  section,
  onSectionChange,
  headerExtra,
  children,
}: {
  lng: string
  workspaceName: string
  workspaceSubtitle?: string
  listHref: string
  section: WorkspaceSection
  onSectionChange: (section: WorkspaceSection) => void
  headerExtra?: ReactNode
  children: ReactNode
}) {
  const { t } = useSiteI18n(lng)
  const homeHref = `/${lng}`

  return (
    <SidebarProvider>
      <div className="dash-shell dash-shell--sidebar workspace-app-shell">
      <Sidebar collapsible="icon" variant="inset">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="lg"
                tooltip={t("common:brand")}
                render={<PrefetchLink href={homeHref} />}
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
                className="workspace-app-shell__workspace-btn"
                tooltip={workspaceName}
              >
                <span className="app-sidebar__logo">
                  <IconTrophy className="icon" />
                </span>
                <span className="guild-switcher__text">
                  <span className="guild-switcher__name">{workspaceName}</span>
                  {workspaceSubtitle ? (
                    <Text muted className="workspace-app-shell__subtitle">
                      {workspaceSubtitle}
                    </Text>
                  ) : null}
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <SidebarBack label={t("nav.myTeams")} render={<PrefetchLink href={listHref} />} />
        </SidebarHeader>

        <SidebarContent>
          <SidebarSection label={t("dashboard:sheets.workspace")} storageKey="workspace.sheets">
            <SidebarMenu>
              {NAV.map(({ id, labelKey, icon: Icon }) => {
                const label = t(labelKey)
                return (
                  <SidebarMenuItem key={id}>
                    <SidebarMenuButton
                      isActive={section === id}
                      tooltip={label}
                      onClick={() => onSectionChange(id)}
                    >
                      <Icon />
                      <span>{label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarSection>
        </SidebarContent>

        <SidebarFooter>
          <NavUser />
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <SidebarInset className="dash-shell__inset">
        <header className="dash-shell__topbar dashboard-shell__header workspace-app-shell__topbar">
          <div className="dashboard-shell__header-inner workspace-app-shell__topbar-inner">
            <SidebarTrigger />
            <div className="workspace-app-shell__topbar-title">
              <Text className="workspace-app-shell__header-title">{workspaceName}</Text>
              {workspaceSubtitle ? (
                <Text muted className="workspace-app-shell__header-subtitle">
                  {workspaceSubtitle}
                </Text>
              ) : null}
            </div>
            {headerExtra ? (
              <span className="workspace-app-shell__topbar-presence">{headerExtra}</span>
            ) : null}
          </div>
        </header>
        <div className="dash-shell__content dashboard-shell__body workspace-app-shell__body">
          <div className="workspace-app-shell__main-inner">{children}</div>
        </div>
      </SidebarInset>
      </div>
    </SidebarProvider>
  )
}