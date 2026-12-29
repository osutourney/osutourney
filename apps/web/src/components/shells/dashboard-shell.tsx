"use client"

import {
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
import { Fragment, useMemo, useState, type ReactNode } from "react"
import { EntityThumb } from "@/components/entity-thumb"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionAccess } from "@/features/dashboard/use-edition-access"
import { useEditionModules } from "@/features/dashboard/use-edition-modules"
import { useUiPortalHost } from "@/hooks/use-ui-portal-host"
import { surfaceForSegment, visibleEditionSurfaces } from "@/features/dashboard/edition-surfaces"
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
import { GuildSwitcher } from "@/components/shells/guild-switcher"
import { NavUser } from "@/components/shells/nav-user"
import {
  communityNav,
  editionNav,
  editionNavSections,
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
  items,
  pathname,
  t,
}: {
  title?: string
  items: NavItem[]
  pathname: string
  t: (key: string) => string
}) {
  if (items.length === 0) return null
  return (
    <SidebarGroup>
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
  guild_id: guildIdProp,
  children,
}: {
  lng: string
  guild_id?: string
  children: ReactNode
}) {
  const pathname = usePathname()
  const { t } = useSiteI18n(lng)
  const params = useParams<{
    guild_id?: string
    tournament_id?: string
    edition_id?: string
  }>()
  const guild_id = guildIdProp ?? params.guild_id
  const tournament_id = params.tournament_id
  const edition_id = params.edition_id

  const root = `/${lng}/dashboard`
  const guildBase = guild_id ? `${root}/${guild_id}` : root
  const tourneyBase =
    guild_id && tournament_id ? `${guildBase}/tournaments/${tournament_id}` : null
  const editionBase =
    tourneyBase && edition_id ? `${tourneyBase}/editions/${edition_id}` : null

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

  const navItems = useMemo(() => {
    if (editionBase) return editionNav(editionBase, visibleEditionSurfaces(access, moduleFlags))
    if (tourneyBase) return tournamentNav(tourneyBase)
    if (guild_id) return communityNav(guildBase)
    return []
  }, [access, editionBase, guildBase, guild_id, moduleFlags, tourneyBase])

  const editionSections = useMemo(
    () =>
      editionBase
        ? editionNavSections(editionBase, visibleEditionSurfaces(access, moduleFlags))
        : [],
    [access, editionBase, moduleFlags],
  )

  const router = useRouter()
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
  if (guild_id) crumbs.push({ label: t("dashboard:nav.tournaments"), href: `${guildBase}/tournaments` })
  if (tourneyBase) crumbs.push({ label: tournamentName ?? "…", href: `${tourneyBase}/editions` })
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
                href={`${tourneyBase}/editions`}
              />
            ) : (
              <GuildSwitcher />
            )}
          </SidebarHeader>
          <SidebarContent>
            {editionBase ? (
              <NavGroup
                pathname={pathname}
                t={t}
                items={[
                  {
                    href: `${tourneyBase}/editions`,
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
                    href: `${guildBase}/tournaments`,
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
          {canManageEdition && opsGuide.visible && edition_id && editionBase ? (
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
