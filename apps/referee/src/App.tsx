import { SeasonAtmosphere } from '@osutourney/ui';
import { useMemo, useState } from 'react';
import { AppContent, type SelectedEdition } from './app-content';
import { IrcConfigDialog } from './features/irc/irc-config-dialog';
import { useIrcState } from './features/irc/use-irc-state';
import { RefErrorBoundary } from './features/shell/ref-error-boundary';
import { RefLoading } from './features/shell/ref-loading';
import { RefTitlebar } from './features/shell/ref-titlebar';
import { RefTopbar } from './features/shell/ref-topbar';
import { RefUpdateGate } from './features/shell/ref-update-gate';
import { useAppPreferences } from './features/shell/use-app-preferences';
import { useRefereeSession } from './features/shell/use-referee-session';
import { useShellTheme } from './features/shell/use-shell-theme';
import { useRejoinMatchChannels } from './features/workspace/use-rejoin-match-channels';
import { ircBridge, isTauriRuntime } from './lib/irc-bridge';
import { createLocalRefereeClient } from './lib/local/client';
import {
  addMatchTab,
  bindMpChannel,
  pickThemedEdition,
  removeMatchTab,
  type OpenMatchTab,
} from './lib/match-tabs';
import { type RemoteLobby, type StaffEdition } from './lib/remote-api';

export function App() {
  const [ircDialogOpen, setIrcDialogOpen] = useState(false)
  const [selectedEdition, setSelectedEdition] = useState<SelectedEdition | null>(null)
  const [openTabs, setOpenTabs] = useState<OpenMatchTab[]>([])
  const [activeTabId, setActiveTabId] = useState<string>("home")

  // Hook order is effect order: preferences, session, IRC listeners, channel rejoin.
  const { locale, setLocale, theme, setTheme, t, seasonOnHome } = useAppPreferences(
    activeTabId === "home" && selectedEdition == null,
  )
  const { accessToken, authReady, remote, user, openLogin, signOut } = useRefereeSession()
  const localClient = useMemo(() => createLocalRefereeClient(), [])
  const { ircState, handleJoinChannel, handleSendCommand } = useIrcState()
  useRejoinMatchChannels(openTabs, ircState.connected)

  const activeMatchTab = openTabs.find((tab) => String(tab.lobby.id) === activeTabId)

  const { shellThemeStyle, loadedEdition } = useShellTheme({
    accessToken,
    remote,
    localClient,
    activeTabId,
    activeMatchTab,
    selectedEdition,
  })

  async function handleLogout() {
    await signOut(() => {
      setSelectedEdition(null)
      setOpenTabs([])
      setActiveTabId("home")
    })
  }

  function handleOpenMatch(lobby: RemoteLobby, edition: StaffEdition) {
    const lobbyId = String(lobby.id)
    const mpId = lobby.externalId
    const ircChannel = mpId ? `#mp_${mpId}` : null
    const themedEdition = pickThemedEdition(loadedEdition, edition)
    setOpenTabs((prev) => addMatchTab(prev, { lobby, edition: themedEdition, ircChannel }))
    setActiveTabId(lobbyId)
    if (ircChannel && isTauriRuntime() && ircState.connected) {
      ircBridge.join(ircChannel).catch((error: unknown) => {
        console.warn("Referee could not join the channel of a match:", error)
      })
    }
  }

  function handleBindMpChannel(lobbyId: string, mpId: string) {
    setOpenTabs((prev) => bindMpChannel(prev, lobbyId, mpId))
  }

  function handleCloseTab(lobbyId: string) {
    const target = openTabs.find((item) => String(item.lobby.id) === lobbyId)
    setOpenTabs((prev) => removeMatchTab(prev, lobbyId))
    if (activeTabId === lobbyId) {
      setActiveTabId("home")
    }
    if (target?.ircChannel && isTauriRuntime() && ircState.connected) {
      ircBridge.part(target.ircChannel).catch((error: unknown) => {
        console.warn("Referee could not leave the channel of a match:", error)
      })
    }
  }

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
      <RefTopbar
        t={t}
        locale={locale}
        onLocaleChange={setLocale}
        theme={theme}
        onThemeChange={setTheme}
        openTabs={openTabs}
        activeTabId={activeTabId}
        onSelectTab={setActiveTabId}
        onCloseTab={handleCloseTab}
        onGoHome={goHome}
        ircConnected={ircState.connected}
        onOpenIrcConfig={() => setIrcDialogOpen(true)}
        user={user}
        onLogin={() => void openLogin()}
        onLogout={() => void handleLogout()}
      />

      <main className="ref-shell__main">
        <div className="ref-shell__content">
          <RefErrorBoundary t={t} onHome={goHome}>
            <AppContent
              t={t}
              locale={locale}
              remote={remote}
              localClient={localClient}
              user={user}
              accessToken={accessToken}
              irc={ircState}
              activeTabId={activeTabId}
              activeMatchTab={activeMatchTab}
              selectedEdition={selectedEdition}
              setSelectedEdition={setSelectedEdition}
              onOpenLogin={() => void openLogin()}
              onOpenMatch={handleOpenMatch}
              onGoHome={goHome}
              onBindMpChannel={handleBindMpChannel}
              onOpenIrcConfig={() => setIrcDialogOpen(true)}
              onSendCommand={handleSendCommand}
              onJoinChannel={handleJoinChannel}
            />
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
