import type { Locale } from "@osutourney/i18n"
import type { Dispatch, SetStateAction } from "react"
import { EditionMatches } from "./features/home/edition-matches"
import { StaffHome } from "./features/home/staff-home"
import { LocalEditionHub } from "./features/local/local-edition-hub"
import { RefStatusPage } from "./features/shell/ref-status-page"
import { MatchWorkspace } from "./features/workspace/match-workspace"
import type { RefereeMessageKey } from "./lib/i18n"
import type { IrcStoreState } from "./lib/irc-bridge"
import { isLocalEditionId, isLocalLobbyId } from "./lib/local/client"
import type { OpenMatchTab } from "./lib/match-tabs"
import type {
  AuthUser,
  RefereeRemoteClient,
  RemoteLobby,
  StaffEdition,
  StaffTournament,
} from "./lib/remote-api"

export type SelectedEdition = {
  edition: StaffEdition
  tournament?: StaffTournament
}

type AppContentProps = {
  t: (key: RefereeMessageKey) => string
  locale: Locale
  remote: RefereeRemoteClient
  localClient: RefereeRemoteClient
  user: AuthUser | null
  accessToken: string
  irc: IrcStoreState
  activeTabId: string
  activeMatchTab: OpenMatchTab | undefined
  selectedEdition: SelectedEdition | null
  setSelectedEdition: Dispatch<SetStateAction<SelectedEdition | null>>
  onOpenLogin: () => void
  onOpenMatch: (lobby: RemoteLobby, edition: StaffEdition) => void
  onGoHome: () => void
  onBindMpChannel: (lobbyId: string, mpId: string) => void
  onOpenIrcConfig: () => void
  onSendCommand: (channel: string, command: string) => Promise<void>
  onJoinChannel: (channel: string) => Promise<void>
}

/** Screen of the active tab: home, edition lists or a match workspace. */
export function AppContent({
  t,
  locale,
  remote,
  localClient,
  user,
  accessToken,
  irc,
  activeTabId,
  activeMatchTab,
  selectedEdition,
  setSelectedEdition,
  onOpenLogin,
  onOpenMatch,
  onGoHome,
  onBindMpChannel,
  onOpenIrcConfig,
  onSendCommand,
  onJoinChannel,
}: AppContentProps) {
  const selectedIsLocal = Boolean(
    selectedEdition && isLocalEditionId(String(selectedEdition.edition.id)),
  )

  if (activeTabId !== "home") {
    return activeMatchTab ? (
      <MatchWorkspace
        t={t}
        tab={activeMatchTab}
        remote={
          isLocalLobbyId(String(activeMatchTab.lobby.id)) ||
          isLocalEditionId(String(activeMatchTab.edition.id))
            ? localClient
            : remote
        }
        irc={irc}
        accessToken={accessToken}
        onBindMpChannel={onBindMpChannel}
        onOpenIrcConfig={onOpenIrcConfig}
        onSendCommand={onSendCommand}
        onJoinChannel={onJoinChannel}
      />
    ) : (
      <RefStatusPage kind="notFound" t={t} onHome={onGoHome} />
    )
  }

  if (user && selectedEdition) {
    return selectedIsLocal ? (
      <LocalEditionHub
        t={t}
        edition={selectedEdition.edition}
        remote={remote}
        onBack={() => setSelectedEdition(null)}
        onOpenMatch={onOpenMatch}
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
        onOpenMatch={onOpenMatch}
      />
    )
  }

  return (
    <StaffHome
      t={t}
      locale={locale}
      remote={remote}
      user={user}
      onOpenLogin={onOpenLogin}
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
}
