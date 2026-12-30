import { localeNativeNames, locales, t as i18nT, type Locale } from "@osutourney/i18n"
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  LocaleMenu,
  ThemeMenu,
  type ThemeChoice,
} from "@osutourney/ui"
import { IconLogin2, IconLogout, IconPlug } from "@tabler/icons-react"
import type { RefereeLocale, RefereeMessageKey } from "../../lib/i18n"
import type { OpenMatchTab } from "../../lib/match-tabs"
import type { AuthUser } from "../../lib/remote-api"
import { RefWorkspaceTabs } from "./ref-workspace-tabs"

const LOCALE_REGION: Record<Locale, string> = { en: "us", es: "mx" }
const LOCALE_OPTIONS = locales.map((code) => ({
  code,
  label: localeNativeNames[code],
  region: LOCALE_REGION[code],
}))

type RefTopbarProps = {
  t: (key: RefereeMessageKey) => string
  locale: RefereeLocale
  onLocaleChange: (locale: RefereeLocale) => void
  theme: ThemeChoice
  onThemeChange: (theme: ThemeChoice) => void
  openTabs: OpenMatchTab[]
  activeTabId: string
  onSelectTab: (id: string) => void
  onCloseTab: (id: string) => void
  onGoHome: () => void
  ircConnected: boolean
  onOpenIrcConfig: () => void
  user: AuthUser | null
  onLogin: () => void
  onLogout: () => void
}

export function RefTopbar({
  t,
  locale,
  onLocaleChange,
  theme,
  onThemeChange,
  openTabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onGoHome,
  ircConnected,
  onOpenIrcConfig,
  user,
  onLogin,
  onLogout,
}: RefTopbarProps) {
  return (
    <header className="ref-shell__topbar">
      <button type="button" className="ref-shell__brand" onClick={onGoHome}>
        <img className="ref-shell__brand-mark" src="/brand/logo-mark.svg" alt="" />
        <span>OsuTourney</span>
        <Badge variant="secondary">Referee</Badge>
      </button>

      <RefWorkspaceTabs
        t={t}
        locale={locale}
        openTabs={openTabs}
        activeTabId={activeTabId}
        onSelectTab={onSelectTab}
        onCloseTab={onCloseTab}
      />

      {/* Right controls: identical LocaleMenu + ThemeMenu from @osutourney/ui */}
      <div className="ref-shell__status-group">
        <Button
          size="sm"
          variant={ircConnected ? "secondary" : "outline"}
          onClick={onOpenIrcConfig}
        >
          <IconPlug size={14} />
          <span>
            {ircConnected ? t("statusIrcConnected") : t("statusIrcDisconnected")}
          </span>
        </Button>

        <LocaleMenu
          value={locale}
          options={LOCALE_OPTIONS}
          label={i18nT(locale, "nav.language")}
          onChange={(code) => onLocaleChange(code)}
        />

        <ThemeMenu
          theme={theme}
          onChange={onThemeChange}
          labels={{
            label: i18nT(locale, "theme.label"),
            light: i18nT(locale, "theme.light"),
            dark: i18nT(locale, "theme.dark"),
            system: i18nT(locale, "theme.system"),
          }}
        />

        {user ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button size="sm" variant="ghost">
                  <Avatar>
                    {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt={user.username} /> : null}
                    <AvatarFallback>{user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span>{user.username}</span>
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="ui-nav-menu">
              <DropdownMenuLabel>{user.username}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onLogout}>
                <IconLogout size={15} />
                <span>{i18nT(locale, "auth.logout")}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button type="button" size="default" onClick={onLogin}>
            <IconLogin2 size={16} aria-hidden />
            {i18nT(locale, "auth.login")}
          </Button>
        )}
      </div>
    </header>
  )
}
