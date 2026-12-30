"use client"

import { NavUser } from "@/components/shells/nav-user"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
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
  IconBriefcase,
  IconCreditCard,
  IconKey,
  IconLayoutDashboard,
  IconFileText,
  IconGift,
  IconLicense,
  IconShield,
  IconTournament,
  IconTrophy,
  IconUserStar,
  IconUsers,
} from "@tabler/icons-react"
import { PrefetchLink } from "@/components/prefetch-link"
import { usePathname } from "next/navigation"
import type { ComponentType, ReactNode } from "react"
import "./shell.css"

type OpsNavItem = {
  path: string
  labelKey: string
  icon: ComponentType<{ className?: string }>
}

const NAV: OpsNavItem[] = [
  { path: "", labelKey: "dashboard:ops.navOverview", icon: IconLayoutDashboard },
  { path: "requests", labelKey: "dashboard:ops.navRequests", icon: IconBriefcase },
  { path: "tournaments", labelKey: "dashboard:ops.navTournaments", icon: IconTournament },
  { path: "users", labelKey: "dashboard:ops.navUsers", icon: IconUsers },
  { path: "payments", labelKey: "dashboard:ops.navPayments", icon: IconCreditCard },
  { path: "licenses", labelKey: "dashboard:ops.navLicenses", icon: IconLicense },
  { path: "perks", labelKey: "dashboard:ops.navPerks", icon: IconGift },
  { path: "members", labelKey: "dashboard:ops.navMembers", icon: IconUsers },
  { path: "staging", labelKey: "dashboard:ops.navStaging", icon: IconShield },
  { path: "client-tokens", labelKey: "dashboard:ops.navClientTokens", icon: IconKey },
  { path: "site-templates", labelKey: "dashboard:ops.navSiteTemplates", icon: IconFileText },
  { path: "jobs", labelKey: "dashboard:ops.navJobs", icon: IconBriefcase },
  { path: "contributors", labelKey: "dashboard:ops.navContributors", icon: IconUserStar },
]

export function OpsShell({ lng, children }: { lng: string; children: ReactNode }) {
  const pathname = usePathname()
  const { t } = useSiteI18n(lng)
  const base = `/${lng}/ops`
  const homeHref = `/${lng}`

  return (
    <SidebarProvider>
      <div className="dash-shell dash-shell--sidebar">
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
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>{t("dashboard:ops.title")}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {NAV.map(({ path, labelKey, icon: Icon }) => {
                    const href = path ? `${base}/${path}` : base
                    const active =
                      path === ""
                        ? pathname === base
                        : pathname === href || pathname.startsWith(`${href}/`)
                    return (
                      <SidebarMenuItem key={href}>
                        <SidebarMenuButton
                          isActive={active}
                          tooltip={t(labelKey)}
                          render={<PrefetchLink href={href} />}
                        >
                          <Icon />
                          <span>{t(labelKey)}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <NavUser />
          </SidebarFooter>
          <SidebarRail />
        </Sidebar>
        <SidebarInset className="dash-shell__inset">
          <header className="dash-shell__topbar dashboard-shell__header">
            <div className="dashboard-shell__header-inner">
              <SidebarTrigger />
              <Text muted>{t("dashboard:ops.title")}</Text>
            </div>
          </header>
          <div className="dash-shell__content dashboard-shell__body">{children}</div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  )
}