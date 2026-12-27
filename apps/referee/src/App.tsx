import {
  localeNativeNames,
  locales,
  t as i18nT,
  type Locale,
} from "@osutourney/i18n"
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
  SeasonAtmosphere,
  ThemeMenu,
  type SeasonAtmosphereId,
  type ThemeChoice,
} from "@osutourney/ui"
import {
  IconLogin2,
  IconHome,
  IconLogout,
  IconPlug,
} from "@tabler/icons-react"
import { ApiError } from "@osutourney/api-client"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { invoke } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import { openUrl } from "@tauri-apps/plugin-opener"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react"
import { EditionMatches } from "./features/home/edition-matches"
import { StaffHome } from "./features/home/staff-home"
import { LocalEditionHub } from "./features/local/local-edition-hub"
import { IrcConfigDialog } from "./features/irc/irc-config-dialog"
import { RefErrorBoundary } from "./features/shell/ref-error-boundary"
import { RefLoading } from "./features/shell/ref-loading"
import { RefStatusPage } from "./features/shell/ref-status-page"
import { RefTitlebar } from "./features/shell/ref-titlebar"
import { RefUpdateGate } from "./features/shell/ref-update-gate"
import {
  MatchWorkspace,
  type OpenMatchTab,
} from "./features/workspace/match-workspace"
import { editionThemeStyle } from "./lib/edition-theme"
import { createTranslator, type RefereeLocale } from "./lib/i18n"
import {
  INITIAL_IRC_STATE,
  ircBridge,
  isTauriRuntime,
  reduceIrcLine,
  type IrcStoreState,
} from "./lib/irc-bridge"
import {
  createLocalRefereeClient,
  isLocalEditionId,
  isLocalLobbyId,
} from "./lib/local/client"
import {
  createRefereeRemoteClient,
  DEFAULT_API_URL,
  type RemoteLobby,
  type StaffEdition,
  type StaffTournament,
} from "./lib/remote-api"
import {
  clearRefreshToken,
  loadRefreshToken,
  saveRefreshToken,
  takeDesktopCodeFromUrl,
} from "./lib/session-store"

const THEME_STORAGE_KEY = "osutourney.referee.theme"
const LOCALE_REGION: Record<Locale, string> = { en: "us", es: "mx" }
const LOCALE_OPTIONS = locales.map((code) => ({
  code,
  label: localeNativeNames[code],
  region: LOCALE_REGION[code],
}))

function applyTheme(choice: ThemeChoice) {
  const isDark =
    choice === "dark" ||
    (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  const root = document.documentElement
  root.classList.toggle("dark", isDark)
  root.style.colorScheme = isDark ? "dark" : "light"
}

const SEASON_STORAGE_KEY = "osutourney.web.seasonSkin"
const HEMISPHERE_STORAGE_KEY = "osutourney.web.seasonHemisphere"

/** Resolve preferred season from storage (same buckets as web ThemeProvider). */
function resolveSeasonFromStorage(): SeasonAtmosphereId | null {
  try {
    const pref = localStorage.getItem(SEASON_STORAGE_KEY) || "auto"
    if (pref === "off") return null
    let season = pref
    if (pref === "auto") {
      const month = new Date().getMonth()
      const north = [
        "winter",
        "winter",
        "spring",
        "spring",
        "spring",
        "summer",
        "summer",
        "summer",
        "autumn",
        "autumn",
        "autumn",
        "winter",
      ][month]!
      const hemi = localStorage.getItem(HEMISPHERE_STORAGE_KEY) === "south" ? "south" : "north"
      const invert: Record<string, string> = {
        spring: "autumn",
        summer: "winter",
        autumn: "spring",
        winter: "summer",
      }
      season = hemi === "south" ? invert[north]! : north
    }
    if (season === "spring" || season === "summer" || season === "autumn" || season === "winter") {
      return season
    }
    return null
  } catch {
    return null
  }
}

export function App() {
  const qc = useQueryClient()
  const [locale, setLocale] = useState<RefereeLocale>("es")
  const [theme, setTheme] = useState<ThemeChoice>(() => {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    return stored === "light" || stored === "dark" || stored === "system" ? stored : "system"
  })
  const [seasonPref, setSeasonPref] = useState<SeasonAtmosphereId | null>(() =>
    resolveSeasonFromStorage(),
  )
  const t = useMemo(() => createTranslator(locale), [locale])

  const [accessToken, setAccessToken] = useState<string>("")
  const [ircDialogOpen, setIrcDialogOpen] = useState(false)
  const [ircState, setIrcState] = useState<IrcStoreState>(INITIAL_IRC_STATE)

  const [selectedEdition, setSelectedEdition] = useState<{
    edition: StaffEdition
    tournament?: StaffTournament
  } | null>(null)
  const [openTabs, setOpenTabs] = useState<OpenMatchTab[]>([])
  const [activeTabId, setActiveTabId] = useState<string>("home")

  /** Seasonal chrome only on the staff home entry — not inside editions / match tabs. */
  const seasonOnHome =
    activeTabId === "home" && selectedEdition == null ? seasonPref : null

  useEffect(() => {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
    applyTheme(theme)
    setSeasonPref(resolveSeasonFromStorage())
    if (theme !== "system") return
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const onChange = () => applyTheme("system")
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [theme])

  useEffect(() => {
    const root = document.documentElement
    if (seasonOnHome) {
      root.setAttribute("data-season", seasonOnHome)
      return
    }
    root.removeAttribute("data-season")
  }, [seasonOnHome])

  const [authReady, setAuthReady] = useState(false)
  const refreshInFlightRef = useRef<Promise<string | null> | null>(null)

  const persistTokenPair = useCallback(async (pair: { accessToken: string; refreshToken: string }) => {
    setAccessToken(pair.accessToken)
    await saveRefreshToken(pair.refreshToken)
  }, [])

  /** Rotate stored refresh JWT → access Bearer (Tauri + Vite). */
  const refreshDesktopSession = useCallback(async (): Promise<string | null> => {
    if (refreshInFlightRef.current) return refreshInFlightRef.current
    const job = (async () => {
      try {
        const refreshToken = await loadRefreshToken()
        if (!refreshToken) return null
        const anonClient = createRefereeRemoteClient({ apiUrl: DEFAULT_API_URL })
        const pair = await anonClient.desktopRefresh(refreshToken)
        await persistTokenPair(pair)
        return pair.accessToken
      } catch (error) {
        console.warn("Referee session refresh failed:", error)
        // Only a refused token ends the session: losing the network mid-match must not sign out.
        if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429) {
          await clearRefreshToken()
          setAccessToken("")
        }
        return null
      } finally {
        refreshInFlightRef.current = null
      }
    })()
    refreshInFlightRef.current = job
    return job
  }, [persistTokenPair])

  const remote = useMemo(
    () =>
      createRefereeRemoteClient({
        apiUrl: DEFAULT_API_URL,
        apiKey: accessToken || undefined,
        onDesktopRefresh: refreshDesktopSession,
      }),
    [accessToken, refreshDesktopSession],
  )

  const localClient = useMemo(() => createLocalRefereeClient(), [])

  const selectedIsLocal = Boolean(
    selectedEdition && isLocalEditionId(String(selectedEdition.edition.id)),
  )

  const meQuery = useQuery({
    queryKey: ["ref-me", accessToken],
    queryFn: () => remote.auth.me(),
    enabled: authReady && Boolean(accessToken),
    retry: false,
  })

  // OAuth return (?desktopCode=) then restore from localStorage / keychain
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const codeFromUrl = takeDesktopCodeFromUrl()
        if (codeFromUrl) {
          const anonClient = createRefereeRemoteClient({ apiUrl: DEFAULT_API_URL })
          // Always persist — React Strict Mode may cancel before setAuthReady.
          const pair = await anonClient.desktopExchange(codeFromUrl)
          await persistTokenPair(pair)
          return
        }
        await refreshDesktopSession()
      } catch (error) {
        console.error("Referee session bootstrap failed:", error)
      } finally {
        if (!cancelled) setAuthReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
    // Intentionally once on mount: token bootstrap must not re-run on callback identity churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only session restore
  }, [])

  // Tauri loopback OAuth → same token persistence as Vite ?desktopCode=
  useEffect(() => {
    if (!isTauriRuntime()) return
    let unlisten: (() => void) | undefined
    void listen<string>("auth:desktop-code", async (ev) => {
      try {
        const anonClient = createRefereeRemoteClient({ apiUrl: DEFAULT_API_URL })
        const pair = await anonClient.desktopExchange(ev.payload)
        await persistTokenPair(pair)
        void qc.invalidateQueries({ queryKey: ["ref-me"] })
      } catch (err) {
        console.error("Desktop OAuth exchange failed:", err)
      }
    }).then((fn) => {
      unlisten = fn
    })
    return () => {
      unlisten?.()
    }
  }, [qc, persistTokenPair])

  useEffect(() => {
    if (!isTauriRuntime()) return
    let unlistenLine: (() => void) | undefined
    let unlistenStatus: (() => void) | undefined

    void ircBridge
      .onLine((ev) => {
        setIrcState((prev) => reduceIrcLine(prev, ev))
      })
      .then((fn) => {
        unlistenLine = fn
      })

    void ircBridge
      .onStatus((status) => {
        setIrcState((prev) => ({
          ...prev,
          connected: status.connected,
          username: status.username,
          error: status.error,
        }))
      })
      .then((fn) => {
        unlistenStatus = fn
      })

    return () => {
      unlistenLine?.()
      unlistenStatus?.()
    }
  }, [])

  // A new connection starts outside every channel, also after losing the previous one.
  const openTabsRef = useRef(openTabs)
  useEffect(() => {
    openTabsRef.current = openTabs
  }, [openTabs])
  useEffect(() => {
    if (!ircState.connected || !isTauriRuntime()) return
    for (const tab of openTabsRef.current) {
      if (!tab.ircChannel) continue
      ircBridge.join(tab.ircChannel).catch((error: unknown) => {
        console.warn("Referee could not join the channel of a match:", error)
      })
    }
  }, [ircState.connected])

  const activeMatchTab = openTabs.find((tab) => String(tab.lobby.id) === activeTabId)

  const editionThemeId =
    activeTabId !== "home" && activeMatchTab
      ? String(activeMatchTab.edition.id)
      : selectedEdition
        ? String(selectedEdition.edition.id)
        : null

  const themeClient =
    editionThemeId && isLocalEditionId(editionThemeId) ? localClient : remote

  const editionThemeQuery = useQuery({
    queryKey: ["ref-edition", editionThemeId ?? "", isLocalEditionId(editionThemeId ?? "") ? "local" : "remote"],
    queryFn: () => themeClient.getEdition(String(editionThemeId)),
    enabled: Boolean(accessToken && editionThemeId),
    staleTime: 60_000,
  })

  const shellThemeStyle = useMemo(() => {
    if (!editionThemeId) return undefined
    const edition =
      editionThemeQuery.data ??
      activeMatchTab?.edition ??
      selectedEdition?.edition
    if (!edition) return undefined
    return editionThemeStyle({
      edition,
      tournament: edition.tournament ?? selectedEdition?.tournament,
    }) as CSSProperties
  }, [
    editionThemeId,
    editionThemeQuery.data,
    activeMatchTab?.edition,
    selectedEdition?.edition,
    selectedEdition?.tournament,
  ])

  async function handleOpenLogin() {
    if (isTauriRuntime()) {
      const callbackUrl = await invoke<string>("auth_start_loopback")
      const loginUrl = remote.auth.osuLoginUrl(callbackUrl)
      await openUrl(loginUrl)
      return
    }
    // Same-window return so `?desktopCode=` lands on this document.
    window.location.assign(remote.auth.osuLoginUrl(window.location.origin))
  }

  async function handleLogout() {
    await clearRefreshToken()
    setAccessToken("")
    setSelectedEdition(null)
    setOpenTabs([])
    setActiveTabId("home")
    void qc.invalidateQueries({ queryKey: ["ref-me"] })
  }

  function handleOpenMatch(lobby: RemoteLobby, edition: StaffEdition) {
    const lobbyId = String(lobby.id)
    const mpId = lobby.externalId ?? lobby.external_id
    const ircChannel = mpId ? `#mp_${mpId}` : null
    const themedEdition =
      editionThemeQuery.data &&
      String(editionThemeQuery.data.id) === String(edition.id)
        ? editionThemeQuery.data
        : edition
    setOpenTabs((prev) => {
      if (prev.some((item) => String(item.lobby.id) === lobbyId)) return prev
      return [...prev, { lobby, edition: themedEdition, ircChannel }]
    })
    setActiveTabId(lobbyId)
    if (ircChannel && isTauriRuntime() && ircState.connected) {
      void ircBridge.join(ircChannel)
    }
  }

  function handleBindMpChannel(lobbyId: string, mpId: string) {
    const ircChannel = `#mp_${mpId}`
    setOpenTabs((prev) =>
      prev.map((item) =>
        String(item.lobby.id) === lobbyId
          ? {
              ...item,
              ircChannel,
              lobby: { ...item.lobby, externalId: mpId },
            }
          : item,
      ),
    )
  }

  function handleCloseTab(lobbyId: string) {
    const target = openTabs.find((item) => String(item.lobby.id) === lobbyId)
    setOpenTabs((prev) => prev.filter((item) => String(item.lobby.id) !== lobbyId))
    if (activeTabId === lobbyId) {
      setActiveTabId("home")
    }
    if (target?.ircChannel && isTauriRuntime() && ircState.connected) {
      void ircBridge.part(target.ircChannel)
    }
  }

  async function handleJoinChannel(channel: string) {
    if (isTauriRuntime() && ircState.connected) {
      await ircBridge.join(channel)
    }
  }

  async function handleSendCommand(channel: string, message: string) {
    if (isTauriRuntime() && ircState.connected) {
      await ircBridge.send(channel, message)
    }
    setIrcState((prev) =>
      reduceIrcLine(prev, {
        raw: `PRIVMSG ${channel} :${message}`,
        prefix: prev.username ?? "me",
        command: "PRIVMSG",
        channel,
        sender: prev.username ?? "me",
        text: message,
      }),
    )
  }

  const user = meQuery.data ?? null

  function goHome() {
    setActiveTabId("home")
    setSelectedEdition(null)
  }

  if (!authReady) {
    return (
      <div className="ref-shell theme-scope ref-shell--desktop">
        <RefTitlebar />
        <RefLoading brand="OsuTourney" label={t("bootLoading")} />
      </div>
    )
  }

  return (
    <div
      className="ref-shell theme-scope ref-shell--desktop"
      style={shellThemeStyle}
    >
      {seasonOnHome ? <SeasonAtmosphere season={seasonOnHome} /> : null}
      <RefUpdateGate t={t} />
      <RefTitlebar />
      <header className="ref-shell__topbar">
        <button type="button" className="ref-shell__brand" onClick={goHome}>
          <img className="ref-shell__brand-mark" src="/brand/logo-mark.svg" alt="" />
          <span>OsuTourney</span>
          <Badge variant="secondary">Referee</Badge>
        </button>

        {/* Navigation / Multi-match tabs */}
        <nav className="ref-shell__tabs" aria-label="Workspace tabs">
          <button
            type="button"
            className={`ref-shell__tab${activeTabId === "home" ? " ref-shell__tab--active" : ""}`}
            onClick={() => setActiveTabId("home")}
          >
            <IconHome size={15} />
            <span>{i18nT(locale, "nav.home")}</span>
          </button>

          {openTabs.map((tab) => {
            const id = String(tab.lobby.id)
            const settings = (tab.lobby.settings ?? {}) as Record<string, unknown>
            const idxRaw = settings.match_index ?? settings.matchIndex
            const idx =
              typeof idxRaw === "number"
                ? idxRaw
                : typeof idxRaw === "string" && idxRaw.trim()
                  ? Number(idxRaw)
                  : NaN
            const indexLabel = Number.isFinite(idx)
              ? t("matchIndexBadge").replace("{n}", String(idx))
              : null
            return (
              <button
                key={id}
                type="button"
                className={`ref-shell__tab${activeTabId === id ? " ref-shell__tab--active" : ""}`}
                onClick={() => setActiveTabId(id)}
              >
                {indexLabel ? <span className="ref-shell__tab-index">{indexLabel}</span> : null}
                <span>{tab.lobby.name}</span>
                <span
                  role="button"
                  tabIndex={0}
                  className="ref-shell__tab-close"
                  aria-label="Close tab"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleCloseTab(id)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.stopPropagation()
                      handleCloseTab(id)
                    }
                  }}
                >
                  ×
                </span>
              </button>
            )
          })}
        </nav>

        {/* Right controls: identical LocaleMenu + ThemeMenu from @osutourney/ui */}
        <div className="ref-shell__status-group">
          <Button
            size="sm"
            variant={ircState.connected ? "secondary" : "outline"}
            onClick={() => setIrcDialogOpen(true)}
          >
            <IconPlug size={14} />
            <span>
              {ircState.connected ? t("statusIrcConnected") : t("statusIrcDisconnected")}
            </span>
          </Button>

          <LocaleMenu
            value={locale}
            options={LOCALE_OPTIONS}
            label={i18nT(locale, "nav.language")}
            onChange={(code) => setLocale(code)}
          />

          <ThemeMenu
            theme={theme}
            onChange={setTheme}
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
                <DropdownMenuItem variant="destructive" onClick={() => void handleLogout()}>
                  <IconLogout size={15} />
                  <span>{i18nT(locale, "auth.logout")}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button type="button" size="default" onClick={() => void handleOpenLogin()}>
              <IconLogin2 size={16} aria-hidden />
              {i18nT(locale, "auth.login")}
            </Button>
          )}
        </div>
      </header>

      <main className="ref-shell__main">
        <div className="ref-shell__content">
          <RefErrorBoundary t={t} onHome={goHome}>
            {activeTabId === "home" ? (
              user && selectedEdition ? (
                selectedIsLocal ? (
                  <LocalEditionHub
                    t={t}
                    edition={selectedEdition.edition}
                    remote={remote}
                    onBack={() => setSelectedEdition(null)}
                    onOpenMatch={handleOpenMatch}
                  />
                ) : (
                  <EditionMatches
                    t={t}
                    locale={locale}
                    remote={remote}
                    user={user}
                    edition={selectedEdition.edition}
                    tournament={selectedEdition.tournament}
                    onBack={() => setSelectedEdition(null)}
                    onOpenMatch={handleOpenMatch}
                  />
                )
              ) : (
                <StaffHome
                  t={t}
                  locale={locale}
                  remote={remote}
                  user={user}
                  onOpenLogin={() => void handleOpenLogin()}
                  onSelectEdition={(edition, tournament) => {
                    setSelectedEdition({ edition, tournament })
                    if (isLocalEditionId(String(edition.id))) return
                    void remote
                      .getEdition(String(edition.id))
                      .then((full) => {
                        setSelectedEdition({
                          edition: full,
                          tournament: full.tournament ?? tournament,
                        })
                      })
                      .catch(() => {
                        /* keep card payload if hydrate fails */
                      })
                  }}
                />
              )
            ) : activeMatchTab ? (
              <MatchWorkspace
                t={t}
                tab={activeMatchTab}
                remote={
                  isLocalLobbyId(String(activeMatchTab.lobby.id)) ||
                  isLocalEditionId(String(activeMatchTab.edition.id))
                    ? localClient
                    : remote
                }
                irc={ircState}
                accessToken={accessToken}
                onBindMpChannel={handleBindMpChannel}
                onOpenIrcConfig={() => setIrcDialogOpen(true)}
                onSendCommand={handleSendCommand}
                onJoinChannel={handleJoinChannel}
              />
            ) : (
              <RefStatusPage kind="notFound" t={t} onHome={goHome} />
            )}
          </RefErrorBoundary>
        </div>
      </main>

      <IrcConfigDialog
        t={t}
        open={ircDialogOpen}
        onOpenChange={setIrcDialogOpen}
        irc={ircState}
      />
    </div>
  )
}
