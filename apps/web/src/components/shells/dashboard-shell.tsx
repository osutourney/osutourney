"use client"

import { OPEN_SETUP_EVENT } from "@/features/setup-wizard/open-setup-event"
import { RoleDeskSwitcher } from "./role-desk-switcher"
import { useRoleDesk } from "@/hooks/use-role-desk"
import { deskSurfaces, type RoleDeskKey } from "@/lib/role-desks"
import {
  Badge,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  CommandPalette,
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
  useCommandPaletteShortcut,
  type CommandItem,
} from "@osutourney/ui"
import {
  IconArrowLeft,
  IconChecklist,
  IconRoute,
  IconSearch,
  IconTrophy,
} from "@tabler/icons-react"
import { PrefetchLink } from "@/components/prefetch-link"
import { useParams, usePathname, useRouter } from "next/navigation"
import { Fragment, useMemo, useState, type ReactNode, useEffect } from "react"
import { EntityThumb } from "@/components/entity-thumb"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionAccess } from "@/hooks/use-edition-access"
import { useEditionModules } from "@/hooks/use-edition-modules"
import { useUiPortalHost } from "@/hooks/use-ui-portal-host"
import { surfaceForSegment, visibleEditionSurfaces } from "@/lib/dashboard-surfaces"
import { labelOf } from "@/components/resource-list"
import { canAny } from "@/lib/staff-access"
import {
  EditionOpsGuide,
  EditionOpsStrip,
  useEditionOpsGuide,
} from "@/features/ops-guide/edition-ops-guide"
import {
  EditionSetupWizard,
  useEditionSetupWizard,
} from "@/features/setup-wizard/edition-setup-wizard"
import { useTournamentGuildId } from "@/hooks/use-tournament-guild"
import { NavUser } from "@/components/shells/nav-user"
import {
  editionNav,
  overviewNav, editionNavSections,
  tournamentNav,
  type NavItem,
} from "@/components/shells/dashboard-nav"
import "./shell.css"

type Crumb = { label: string; href?: string }

function isActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href || pathname === `${item.href}/`
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}

function NavGroup({
  title,
  accent,
  items,
  pathname,
  t,
}: {
  title?: string
  accent?: string
  items: NavItem[]
  pathname: string
  t: (key: string) => string
}) {
  if (items.length === 0) return null
  return (
    <SidebarGroup data-accent={accent}>
      {title ? <SidebarGroupLabel>{title}</SidebarGroupLabel> : null}
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const Icon = item.icon
            const label = t(`dashboard:${item.labelKey}`)
            return (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  isActive={isActive(item, pathname)}
                  tooltip={label}
                  render={<PrefetchLink href={item.href} />}
                >
                  <Icon className="sidebar__menu-icon" />
                  <span>{label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

/** Tournament (and edition) identity under the brand, linking back one level. */
function EntityHeader({
  name,
  subtitle,
  icon,
  href,
}: {
  name: string
  subtitle?: string
  icon?: string | null
  href: string
}) {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton size="lg" tooltip={name} render={<PrefetchLink href={href} />}>
          <EntityThumb kind="icon" src={icon} name={name} className="dash-shell__entity-thumb" />
          <span className="dash-shell__entity">
            <span className="dash-shell__entity-name">{name}</span>
            {subtitle ? <span className="dash-shell__entity-sub">{subtitle}</span> : null}
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

export function DashboardShell({
  lng,
  children,
}: {
  lng: string
  children: ReactNode
}) {
  const pathname = usePathname()
  const { t } = useSiteI18n(lng)
  const params = useParams<{
    tournament_id?: string
    edition_id?: string
  }>()
  const tournament_id = params.tournament_id
  const edition_id = params.edition_id

  const root = `/${lng}/dashboard`
  const tourneyBase = tournament_id ? `${root}/${tournament_id}` : null
  const editionBase = tourneyBase && edition_id ? `${tourneyBase}/${edition_id}` : null
  const guild_id = useTournamentGuildId(tournament_id)

  const { edition, tournament, modules: moduleFlags } = useEditionModules(edition_id, tournament_id)
  const { access } = useEditionAccess(edition_id)
  const canManageEdition = Boolean(edition_id && canAny(access, ["manageAll"]))
  const setupWizard = useEditionSetupWizard({
    editionId: edition_id,
    edition: edition ?? null,
    canManage: canManageEdition,
  })
  const opsGuide = useEditionOpsGuide({
    editionId: edition_id,
    edition: edition ?? null,
    canManage: canManageEdition,
  })

  const portalHost = useUiPortalHost()

  const tournamentName = tournament ? labelOf(tournament, t("dashboard:nav.tourneySection")) : undefined
  const editionName = edition ? labelOf(edition, t("dashboard:nav.editionSection")) : undefined
  const tournamentIcon = typeof tournament?.logoUrl === "string" ? tournament.logoUrl : null

  const { desks, desk, choose } = useRoleDesk(access)
  const surfaces = useMemo(
    () => deskSurfaces(desk, visibleEditionSurfaces(access, moduleFlags)),
    [access, desk, moduleFlags],
  )

  const navItems = useMemo(() => {
    if (editionBase) return editionNav(editionBase, surfaces)
    if (tourneyBase) return tournamentNav(tourneyBase, Boolean(guild_id))
    return []
  }, [editionBase, guild_id, surfaces, tourneyBase])

  const editionSections = useMemo(
    () => {
      if (!editionBase) return []
      const sections = editionNavSections(editionBase, surfaces)
      // Only hosts have an overview, and only while they work at their own desk.
      if (desk !== "host" || !sections[0]) return sections
      return [{ ...sections[0], items: [overviewNav(editionBase), ...sections[0].items] }, ...sections.slice(1)]
    },
    [desk, editionBase, surfaces],
  )

  const router = useRouter()
  // Changing desk lands on its first surface, unless the current page belongs to it too.
  function switchDesk(next: RoleDeskKey) {
    choose(next)
    if (!editionBase) return
    const open = deskSurfaces(next, visibleEditionSurfaces(access, moduleFlags))
    const current = pathname.slice(editionBase.length).split("/").filter(Boolean)[0]
    if (current && open.some((surface) => surface.segment === current)) return
    const first = editionNav(editionBase, open)[0]
    if (first) router.push(first.href)
  }
  const reopenSetup = setupWizard.reopen
  useEffect(() => {
    const open = () => reopenSetup()
    window.addEventListener(OPEN_SETUP_EVENT, open)
    return () => window.removeEventListener(OPEN_SETUP_EVENT, open)
  }, [reopenSetup])
  const [paletteOpen, setPaletteOpen] = useState(false)
  useCommandPaletteShortcut(() => setPaletteOpen((open) => !open))
  const paletteItems = useMemo<CommandItem[]>(() => {
    const sections = editionBase
      ? editionSections.map((s) => ({ group: t(`dashboard:${s.titleKey}`), items: s.items }))
      : [{ group: undefined, items: navItems }]
    return sections.flatMap(({ group, items }) =>
      items.map((item) => {
        const Icon = item.icon
        return {
          id: item.href,
          group,
          label: t(`dashboard:${item.labelKey}`),
          icon: <Icon className="icon" />,
          onSelect: () => router.push(item.href),
        }
      }),
    )
  }, [editionBase, editionSections, navItems, router, t])

  const crumbs: Crumb[] = []
  if (tourneyBase) crumbs.push({ label: t("dashboard:nav.tournaments"), href: root })
  if (tourneyBase) crumbs.push({ label: tournamentName ?? "…", href: tourneyBase })
  if (editionBase) crumbs.push({ label: editionName ?? "…", href: editionBase })
  if (editionBase) {
    const segment = pathname.slice(editionBase.length).split("/").filter(Boolean)[0]
    const surface = surfaceForSegment(segment)
    if (surface) {
      crumbs.push({ label: t(`dashboard:nav.${surface.key}`), href: `${editionBase}/${surface.segment}` })
    }
  }
  if (crumbs.length === 0) crumbs.push({ label: t("dashboard:index.title") })

  const sectionTitle = editionBase
    ? t("dashboard:nav.editionSection")
    : tourneyBase
      ? t("dashboard:nav.tourneySection")
      : t("dashboard:nav.section")

  return (
    <SidebarProvider>
      <div ref={portalHost} className="dash-shell dash-shell--sidebar">
        <Sidebar collapsible="icon" variant="inset">
          <SidebarHeader>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton size="lg" tooltip="OsuTourney" render={<PrefetchLink href={root} />}>
                  <span className="app-sidebar__logo">
                    <IconTrophy className="icon" />
                  </span>
                  <span className="app-sidebar__brand-name">OsuTourney</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
            <SidebarSeparator className="app-sidebar__separator" />
            {tourneyBase ? (
              <EntityHeader
                name={tournamentName ?? "…"}
                subtitle={editionBase ? editionName : undefined}
                icon={tournamentIcon}
                href={tourneyBase}
              />
            ) : null}
            {editionBase && desks.length > 1 && desk ? (
              <RoleDeskSwitcher desks={desks} desk={desk} onChange={switchDesk} t={t} />
            ) : null}
          </SidebarHeader>
          <SidebarContent>
            {editionBase ? (
              <NavGroup
                pathname={pathname}
                t={t}
                items={[
                  {
                    href: tourneyBase!,
                    labelKey: "nav.backToEditions",
                    icon: IconArrowLeft,
                  },
                ]}
              />
            ) : null}
            {tourneyBase && !editionBase ? (
              <NavGroup
                pathname={pathname}
                t={t}
                items={[
                  {
                    href: root,
                    labelKey: "nav.backToTourneys",
                    icon: IconArrowLeft,
                  },
                ]}
              />
            ) : null}
            {editionBase ? (
              editionSections.map((section) => (
                <NavGroup
                  key={section.titleKey}
                  pathname={pathname}
                  t={t}
                  title={t(`dashboard:${section.titleKey}`)}
                  accent={section.accent}
                  items={section.items}
                />
              ))
            ) : (
              <NavGroup pathname={pathname} t={t} title={sectionTitle} items={navItems} />
            )}
          </SidebarContent>
          <SidebarFooter>
            <NavUser />
          </SidebarFooter>
          <SidebarRail />
        </Sidebar>
        <SidebarInset className="dash-shell__inset">
          <header className="dash-shell__topbar dashboard-shell__header">
            <SidebarTrigger />
            <Breadcrumb className="dash-shell__crumb">
              <BreadcrumbList>
                {crumbs.map((crumb, index) => {
                  const last = index === crumbs.length - 1
                  return (
                    <Fragment key={`${crumb.label}-${index}`}>
                      <BreadcrumbItem>
                        {last || !crumb.href ? (
                          <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                        ) : (
                          <BreadcrumbLink render={<PrefetchLink href={crumb.href} />}>
                            {crumb.label}
                          </BreadcrumbLink>
                        )}
                      </BreadcrumbItem>
                      {last ? null : <BreadcrumbSeparator />}
                    </Fragment>
                  )
                })}
              </BreadcrumbList>
            </Breadcrumb>
            {edition_id && desk ? (
              <Badge variant="secondary" className="dash-shell__role">{t(`dashboard:roleDesk.${desk}`)}</Badge>
            ) : null}
            <div className="dash-shell__topbar-actions">
              <Button
                size="sm"
                variant="outline"
                className="dash-shell__search"
                onClick={() => setPaletteOpen(true)}
              >
                <IconSearch size={16} aria-hidden />
                <span className="dash-shell__topbar-label">{t("dashboard:nav.searchOpen")}</span>
                <kbd className="kit-kbd">Ctrl K</kbd>
              </Button>
              {canManageEdition && opsGuide.visible ? (
                <Button
                  size="sm"
                  variant={opsGuide.pending ? "secondary" : "ghost"}
                  className="dash-shell__tutorial-btn"
                  onClick={() => opsGuide.reopen()}
                >
                  <IconRoute size={16} aria-hidden />
                  <span className="dash-shell__topbar-label">{t("dashboard:edition.opsGuide.open")}</span>
                  {opsGuide.pending ? (
                    <span className="ops-guide__pending-dot" aria-hidden />
                  ) : null}
                </Button>
              ) : null}
              {canManageEdition ? (
                <Button
                  size="sm"
                  variant={setupWizard.pending ? "secondary" : "ghost"}
                  className="dash-shell__tutorial-btn"
                  onClick={() => setupWizard.reopen()}
                >
                  <IconChecklist size={16} aria-hidden />
                  <span className="dash-shell__topbar-label">{t("dashboard:setupWizard.open")}</span>
                  {setupWizard.pending ? (
                    <span className="setup-wizard__pending-dot" aria-hidden />
                  ) : null}
                </Button>
              ) : null}
            </div>
          </header>
          {canManageEdition && opsGuide.visible && edition_id && editionBase && pathname !== editionBase ? (
            <EditionOpsStrip
              editionId={edition_id}
              editionBase={editionBase}
              edition={edition}
              onOpenGuide={() => opsGuide.reopen()}
            />
          ) : null}
          <div className="dash-shell__content dashboard-shell__body">{children}</div>
        </SidebarInset>
      </div>
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        items={paletteItems}
        title={t("dashboard:nav.searchTitle")}
        placeholder={t("dashboard:nav.searchPlaceholder")}
        emptyLabel={t("dashboard:nav.searchEmpty")}
      />
      {canManageEdition && edition_id && tournament_id ? (
        <EditionSetupWizard
          open={setupWizard.open}
          onOpenChange={setupWizard.setOpen}
          editionId={edition_id}
          tournamentId={tournament_id}
          edition={edition}
          tournament={tournament}
        />
      ) : null}
      {canManageEdition && opsGuide.visible && edition_id && editionBase ? (
        <EditionOpsGuide
          open={opsGuide.open}
          onOpenChange={opsGuide.setOpen}
          editionId={edition_id}
          editionBase={editionBase}
          edition={edition}
        />
      ) : null}
    </SidebarProvider>
  )
}
