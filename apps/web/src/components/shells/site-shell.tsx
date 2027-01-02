"use client"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  CommandPalette,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Stack,
  ThemedPortal,
  ThemeMenu,
  useCommandPaletteShortcut,
  type CommandItem,
} from "@osutourney/ui"
import {
  IconLogin2,
  IconHeart,
  IconDeviceGamepad2,
  IconLayoutDashboard,
  IconLogout,
  IconMenu2,
  IconSearch,
  IconSettings,
  IconShieldCheck,
  IconTrophy,
  IconUsersGroup,
} from "@tabler/icons-react"
import Link from "next/link"
import { PrefetchLink } from "@/components/prefetch-link"
import { usePathname, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { useMemo, useState, type ReactNode } from "react"
import { useAuth } from "@/features/auth/auth-provider"
import { useTheme } from "@/components/theme-provider"
import { CookieNotice } from "@/components/cookie-notice"
import { LocaleSwitcher } from "@/components/locale-switcher"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getOpsMe } from "@/features/ops/api"
import { OSUTOURNEY_SOCIALS } from "@/lib/osutourney-socials"
import { socialNetworkIcon } from "@/lib/social-link-meta"
import "./shell.css"

function NavLink({
  href,
  active,
  children,
  onNavigate,
}: {
  href: string
  active: boolean
  children: ReactNode
  onNavigate?: () => void
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={cn("site-navbar__link", active && "is-active")}
    >
      {children}
    </Link>
  )
}

export function SiteShell({ lng, children }: { lng: string; children: ReactNode }) {
  const pathname = usePathname()
  const { user, login, logout, loading } = useAuth()
  const { theme, setTheme } = useTheme()
  const { t } = useSiteI18n(lng)
  const [mobileOpen, setMobileOpen] = useState(false)
  const base = `/${lng}`

  // App shells (dashboard / ops / sheets / tournament hub+portal) own their chrome —
  // hide the marketing navbar + footer to avoid double chrome.
  // Dashboard index keeps marketing chrome; only guild+ nested routes own a sidebar.
  const isDashboardIndex =
    pathname === `${base}/dashboard` || pathname === `${base}/dashboard/`
  // The frame of the sheet editor's preview draws a public surface and nothing else.
  const isSheetPreview = pathname === `${base}/sheet-preview`
  const hideChrome =
    isSheetPreview ||
    (pathname.startsWith(`${base}/dashboard`) && !isDashboardIndex) ||
    pathname.startsWith(`${base}/ops`) ||
    pathname.startsWith(`${base}/sheets`) ||
    pathname.startsWith(`${base}/tournaments/`)

  const isLanding = pathname === base || pathname === `${base}/`

  const opsMe = useQuery({
    queryKey: ["ops-me-nav"],
    queryFn: getOpsMe,
    enabled: Boolean(user) && !hideChrome,
    retry: false,
  })
  const showOps = Boolean(opsMe.data)

  const referee = `${base}/referee`
  const pricing = `${base}/pricing`

  const primaryLinks = [
    { href: base, label: t("nav.home"), exact: true },
    { href: `${base}/tournaments`, label: t("nav.tournaments") },
    { href: `${base}/commands`, label: t("nav.commands") },
  ]

  const productLinks = [
    { href: pricing, label: t("nav.donations") },
    { href: `${base}/tournaments`, label: t("nav.tournaments") },
    { href: `${base}/leaderboard`, label: t("nav.leaderboard") },
    { href: `${base}/contributors`, label: t("nav.contributors") },
    { href: `${base}/dashboard`, label: t("nav.dashboard") },
  ]

  const legalLinks = [
    { href: `${base}/terms`, label: t("footer.terms") },
    { href: `${base}/privacy`, label: t("footer.privacy") },
    { href: `${base}/cookies`, label: t("footer.cookies") },
    { href: `${base}/refunds`, label: t("footer.refunds") },
    { href: `${base}/license`, label: t("footer.license") },
  ]

  // App shells own their landmarks; the marketing chrome gets one <main> to skip to.
  const MainTag = hideChrome ? "div" : "main"
  const router = useRouter()
  const [paletteOpen, setPaletteOpen] = useState(false)
  useCommandPaletteShortcut(() => setPaletteOpen((open) => !open))
  const paletteItems = useMemo<CommandItem[]>(() => {
    const seen = new Set<string>()
    return [
      ...primaryLinks,
      { href: referee, label: t("nav.referee") },
      { href: pricing, label: t("nav.donations") },
      ...productLinks,
      ...legalLinks,
    ]
      .filter((link) => !seen.has(link.href) && seen.add(link.href))
      .map((link) => ({
        id: link.href,
        label: link.label,
        onSelect: () => router.push(link.href),
      }))
    // Links are rebuilt every render from `base` and `t`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, router, t])

  function pathActive(path: string, end?: boolean) {
    if (end) return pathname === path
    return pathname === path || pathname.startsWith(`${path}/`)
  }

  const donationsClass = cn(
    "site-navbar__cta",
    "site-navbar__cta--donations",
    pathActive(pricing) && "is-active",
  )

  const refereeClass = cn(
    "site-navbar__cta",
    "site-navbar__cta--referee",
    pathActive(referee) && "is-active",
  )

  return (
    <div className="app-shell">
      {!hideChrome ? (
        <a href="#main-content" className="skip-link">
          {t("nav.skipToContent")}
        </a>
      ) : null}
      {!hideChrome ? (
        <header className="site-navbar">
          <div className="site-navbar__inner">
            <Link href={base} className="site-navbar__brand" aria-label="OsuTourney">
              <span className="site-navbar__logo" aria-hidden>
                <img src="/brand/logo-mark.svg" alt="" width={28} height={28} />
              </span>
              <span className="site-navbar__brand-name">OsuTourney</span>
            </Link>

            <nav className="site-navbar__nav" aria-label={t("nav.primary")}>
              {primaryLinks.map((link) => (
                <NavLink
                  key={link.href}
                  href={link.href}
                  active={pathActive(link.href, link.exact)}
                >
                  {link.label}
                </NavLink>
              ))}
            </nav>

            <div className="site-navbar__actions">
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="site-navbar__menu-btn"
                      aria-label={t("nav.menu")}
                    />
                  }
                >
                  <IconMenu2 />
                </SheetTrigger>
                <SheetContent side="left" className="site-navbar__sheet">
                  <SheetHeader className="site-navbar__sheet-header">
                    <SheetTitle>OsuTourney</SheetTitle>
                  </SheetHeader>
                  <Stack as="nav" gap="var(--space-1)" padding="var(--space-4)">
                    {primaryLinks.map((link) => (
                      <Link
                        key={link.href}
                        href={link.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          "site-navbar__sheet-link",
                          pathActive(link.href, link.exact) && "is-active",
                        )}
                      >
                        {link.label}
                      </Link>
                    ))}
                    <Link
                      href={referee}
                      onClick={() => setMobileOpen(false)}
                      className={cn(refereeClass, "site-navbar__cta--stacked")}
                    >
                      <IconDeviceGamepad2 className="icon" aria-hidden />
                      {t("nav.referee")}
                    </Link>
                    <Link
                      href={pricing}
                      onClick={() => setMobileOpen(false)}
                      className={cn(donationsClass, "site-navbar__cta--stacked")}
                    >
                      <IconHeart className="icon" aria-hidden />
                      {t("nav.donations")}
                    </Link>
                  </Stack>
                </SheetContent>
              </Sheet>

              <div className="site-navbar__quick">
                <Link href={referee} className={refereeClass}>
                  <IconDeviceGamepad2 className="icon" aria-hidden />
                  {t("nav.referee")}
                </Link>
                <Link href={pricing} className={donationsClass}>
                  <IconHeart className="icon" aria-hidden />
                  {t("nav.donations")}
                </Link>
              </div>

              <div className="site-navbar__tools">
                <Button
                  variant="ghost"
                  size="icon"
                  className="site-navbar__tool-btn"
                  aria-label={t("dashboard:nav.searchOpen")}
                  onClick={() => setPaletteOpen(true)}
                >
                  <IconSearch className="icon" aria-hidden />
                </Button>
                <LocaleSwitcher lng={lng} />

                <ThemeMenu
                  theme={theme}
                  onChange={setTheme}
                  triggerClassName="site-navbar__tool-btn site-navbar__theme-btn"
                  labels={{
                    label: t("theme.label"),
                    light: t("theme.light"),
                    dark: t("theme.dark"),
                    system: t("theme.system"),
                  }}
                />

                {!loading && user ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="default"
                          className="site-navbar__user-btn"
                        />
                      }
                    >
                      <Avatar size="sm" className="site-navbar__avatar">
                        <AvatarImage src={user.avatarUrl ?? undefined} alt="" />
                        <AvatarFallback className="site-navbar__avatar-fallback">
                          {(user.username ?? "?").slice(0, 1).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="site-navbar__user-name">{user.username}</span>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="site-navbar__menu site-navbar__menu--user"
                    >
                      <DropdownMenuGroup>
                        <DropdownMenuLabel className="site-navbar__menu-label--plain">
                          {user.username}
                        </DropdownMenuLabel>
                      </DropdownMenuGroup>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuItem render={<Link href={`${base}/my-tourneys`} />}>
                          <IconTrophy aria-hidden /> {t("nav.myTourneys")}
                        </DropdownMenuItem>
                        <DropdownMenuItem render={<Link href={`${base}/my-teams`} />}>
                          <IconUsersGroup aria-hidden /> {t("nav.myTeams")}
                        </DropdownMenuItem>
                        <DropdownMenuItem render={<Link href={`${base}/dashboard`} />}>
                          <IconLayoutDashboard aria-hidden /> {t("nav.dashboard")}
                        </DropdownMenuItem>
                        {showOps ? (
                          <DropdownMenuItem render={<Link href={`${base}/ops`} />}>
                            <IconShieldCheck aria-hidden /> {t("nav.ops")}
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuItem render={<Link href={`${base}/settings`} />}>
                          <IconSettings aria-hidden /> {t("nav.settings")}
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuItem onClick={() => void logout()}>
                          <IconLogout aria-hidden /> {t("auth.logout")}
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : (
                  <Button
                    type="button"
                    size="default"
                    className="site-navbar__login"
                    onClick={() => login()}
                  >
                    <IconLogin2 className="icon" aria-hidden />
                    <span className="site-navbar__login-text">{t("auth.login")}</span>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </header>
      ) : null}
      <MainTag
        {...(hideChrome ? {} : { id: "main-content", tabIndex: -1 })}
        className={
          hideChrome || isLanding
            ? "app-shell__main app-shell__main--flush"
            : "app-shell__main"
        }
      >
        {children}
      </MainTag>
      {!hideChrome ? (
        <footer className="site-footer">
          <div className="site-footer__inner">
            <div className="site-footer__grid">
              <div className="site-footer__brand">
                <Link href={base} className="site-footer__brand-link">
                  <span className="site-footer__logo" aria-hidden>
                    <img src="/brand/logo-mark.svg" alt="" width={32} height={32} />
                  </span>
                  <span className="site-footer__brand-name">OsuTourney</span>
                </Link>
                <p className="site-footer__blurb">{t("footer.blurb")}</p>
                {OSUTOURNEY_SOCIALS.length ? (
                  <div className="site-footer__social">
                    <p className="site-footer__social-label">{t("footer.social")}</p>
                    <ul className="site-footer__social-list">
                      {OSUTOURNEY_SOCIALS.map((item) => {
                        const Icon = socialNetworkIcon(item.network)
                        return (
                          <li key={item.network}>
                            <a
                              href={item.href}
                              target="_blank"
                              rel="noreferrer"
                              className="site-footer__social-link"
                            >
                              <Icon className="icon" aria-hidden />
                              <span>{item.label}</span>
                            </a>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ) : null}
              </div>
              <nav className="site-footer__col" aria-label={t("footer.product")}>
                <p className="site-footer__col-title">{t("footer.product")}</p>
                <ul className="site-footer__col-list">
                  {productLinks.map((link) => (
                    <li key={link.href}>
                      <PrefetchLink href={link.href} className="site-footer__link">
                        {link.href.includes("/pricing") ? (
                          <span className="site-footer__donations">
                            <IconHeart className="icon icon--sm" aria-hidden />
                            {link.label}
                          </span>
                        ) : (
                          link.label
                        )}
                      </PrefetchLink>
                    </li>
                  ))}
                </ul>
              </nav>
              <nav className="site-footer__col" aria-label={t("nav.legal")}>
                <p className="site-footer__col-title">{t("footer.legal")}</p>
                <ul className="site-footer__col-list">
                  {legalLinks.map((link) => (
                    <li key={link.href}>
                      <PrefetchLink href={link.href} className="site-footer__link">
                        {link.label}
                      </PrefetchLink>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
            <div className="site-footer__bottom">
              <p className="site-footer__copy">
                © {new Date().getFullYear()} Lehenna S.A.S. de C.V.
              </p>
            </div>
          </div>
        </footer>
      ) : null}
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        items={paletteItems}
        title={t("dashboard:nav.searchTitle")}
        placeholder={t("dashboard:nav.searchPlaceholder")}
        emptyLabel={t("dashboard:nav.searchEmpty")}
      />
      {isSheetPreview ? null : (
        <ThemedPortal>
          <CookieNotice lng={lng} />
        </ThemedPortal>
      )}
    </div>
  )
}