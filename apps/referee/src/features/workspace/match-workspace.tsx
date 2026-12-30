import { resolveBroadcastTemplates } from '@osutourney/contracts/broadcast-templates';
import { editionMatchIndex, readMatchMeta } from '@osutourney/contracts/match-meta';
import type { DraftSide } from '@osutourney/contracts/node-draft';
import { mpCommands, type ResultsLabels } from '@osutourney/contracts/referee-helpers';
import { refereeRulesFacts } from '@osutourney/contracts/referee-rules-facts';
import { useQueryClient } from "@tanstack/react-query"
import { useMemo } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { IrcStoreState } from "../../lib/irc-bridge"
import type { OpenMatchTab } from "../../lib/match-tabs"
import {
  broadcastTournamentLabel,
  editionAbbreviation,
} from "../../lib/osu-staff"
import { type RefereeRemoteClient, type RemoteBeatmap } from '../../lib/remote-api';
import { IrcPanel } from "../irc/irc-panel"
import { MatchStateRail } from "./match-state-rail"
import { skipDraftForFormat } from "./draft-ui-helpers"
import { MatchSheet } from "./match-sheet"
import { banchoLobbyNameFor, isLobbyFinished, resolveMpId } from "./match-view"
import { MatchWorkspaceDialogs } from "./match-workspace-dialogs"
import { useDraftActions } from "./use-draft-actions"
import { useEndMatch } from "./use-end-match"
import { useIrcGuard } from "./use-irc-guard"
import { useLobbyCreation } from "./use-lobby-creation"
import { useLobbyRealtime } from "./use-lobby-realtime"
import { useMatchData } from "./use-match-data"
import { useMatchTeams } from "./use-match-teams"
import { WorkspaceBroadcast } from './workspace-broadcast';
import { readLobbySettings } from "@osutourney/contracts/lobby-settings";
import { readEditionSettings } from "@osutourney/contracts/stored-edition-settings";

export type { OpenMatchTab }

type MatchWorkspaceProps = {
  t: (key: RefereeMessageKey) => string
  tab: OpenMatchTab
  remote: RefereeRemoteClient
  irc: IrcStoreState
  accessToken?: string
  onBindMpChannel: (lobbyId: string, mpId: string) => void
  onOpenIrcConfig: () => void
  onSendCommand: (channel: string, command: string) => Promise<void>
  onJoinChannel: (channel: string) => Promise<void>
}

export function MatchWorkspace({
  t,
  tab,
  remote,
  irc,
  accessToken,
  onBindMpChannel,
  onOpenIrcConfig,
  onSendCommand,
  onJoinChannel,
}: MatchWorkspaceProps) {
  const qc = useQueryClient()
  const {
    lobbyId,
    draft,
    edition,
    lobby,
    round,
    match,
    matchId,
    homeTeamId,
    awayTeamId,
    mapWinners,
    teams: teamList,
    players,
    beatmaps: poolBeatmaps,
    targetMappoolId,
  } = useMatchData(tab, remote)

  useLobbyRealtime({ remote, accessToken, lobbyId, matchId })

  const mpId = resolveMpId(tab.ircChannel, lobby.externalId)
  const ircChannel = mpId ? `#mp_${mpId}` : tab.ircChannel
  const channelState = ircChannel ? irc.channels[ircChannel.toLowerCase()] : undefined

  const beatmaps: RemoteBeatmap[] = poolBeatmaps ?? []
  const editionSettings = useMemo(() => readEditionSettings(edition.settings), [edition.settings])
  const lobbySettings = useMemo(() => readLobbySettings(lobby.settings), [lobby.settings])
  const roundSettings = (round?.settings ?? {}) as Record<string, unknown>
  const facts = useMemo(
    () =>
      refereeRulesFacts({
        draft,
        lobbySettings,
        roundSettings,
        editionSettings,
      }),
    [draft, lobbySettings, roundSettings, editionSettings],
  )
  const lobbySize = Math.max(2, (facts.playersPerSide ?? 4) * 2)
  const skipDraft = skipDraftForFormat(facts.format)
  const isQualifier = facts.format === "qualifier"
  const {
    teams,
    hasBothTeams,
    redTeamName,
    blueTeamName,
    homeSeed,
    awaySeed,
    qualifierTeamColumns,
    h2hTeamColumns,
    inviteHint,
  } = useMatchTeams({
    t,
    teams: teamList,
    players,
    homeTeamId,
    awayTeamId,
    storedSettings: lobby.settings,
    isQualifier,
  })
  const lobbyFinished = isLobbyFinished(lobby.status)
  const meta = readMatchMeta(match?.result)
  const broadcastTemplates = resolveBroadcastTemplates(
    editionSettings.match_rules ?? editionSettings.matchRules,
    roundSettings,
    lobbySettings,
    meta,
  )
  const banchoLobbyName = banchoLobbyNameFor({
    abbreviation: editionAbbreviation(edition as Record<string, unknown>),
    hasBothTeams,
    redTeamName,
    blueTeamName,
    lobbyName: lobby.name,
  })

  const tournamentLabel = broadcastTournamentLabel(
    String(edition.tournamentName ?? edition.tournament_name ?? ""),
    String(edition.name ?? edition.edition_name ?? ""),
  )
  const stageLabel = String(round?.name ?? "")
  const scheduledAt = lobby.scheduledAt
  const when = typeof scheduledAt === "string" ? scheduledAt : undefined

  const resultsLabels: ResultsLabels = {
    protects: t("rundownProtects"),
    bans: t("rundownBans"),
    rundown: t("rundownPicks"),
    winner: t("resultsWinner"),
    mpLink: t("resultsMpLink"),
    informative: t("resultsInformative"),
    pickedBy: t("resultsPickedBy"),
  }

  const { ircNeededOpen, setIrcNeededOpen, requireIrc, sendCommand } = useIrcGuard(
    irc.connected,
    onSendCommand,
  )

  async function sendSetRules(channel: string) {
    await sendCommand(
      channel,
      mpCommands.set({
        teamMode: facts.teamModeCode,
        scoreMode: facts.scoreModeCode,
        size: lobbySize,
      }),
    )
  }

  const { creatingLobby, handleCreateLobby } = useLobbyCreation({
    lobbyId,
    irc,
    remote,
    banchoLobbyName,
    requireIrc,
    sendSetRules,
    onBindMpChannel,
    onJoinChannel,
    onSendCommand,
  })
  const { endMatchOpen, setEndMatchOpen, endMatchBusy, handleEndMatch } = useEndMatch({
    lobbyId,
    matchId,
    ircChannel,
    remote,
    requireIrc,
    onSendCommand,
  })
  const draftActions = useDraftActions({
    lobbyId,
    matchId,
    remote,
    draft,
    round,
    editionSettings,
    facts,
    homeTeamId,
    awayTeamId,
    targetMappoolId,
    ircChannel,
    sendCommand,
  })

  const teamOf = (side: DraftSide) => (side === "red" ? redTeamName : blueTeamName)
  const slotOf = (entry: { side?: DraftSide; slot?: string | null; beatmap_id?: number | null }) =>
    entry.slot ?? String(entry.beatmap_id ?? "?")

  const matchIndexNum = editionMatchIndex(
    null,
    match as Record<string, unknown> | undefined,
    lobby as Record<string, unknown>,
  )

  return (
    <div className="ref-match-layout">
      <WorkspaceBroadcast
        t={t}
        tournamentLabel={tournamentLabel}
        stageLabel={stageLabel}
        redTeamName={redTeamName}
        blueTeamName={blueTeamName}
        homeSeed={homeSeed}
        awaySeed={awaySeed}
        meta={meta}
        when={when}
        inviteHint={inviteHint}
        broadcastTemplates={broadcastTemplates}
        draft={draft}
        teamOf={teamOf}
        slotOf={slotOf}
        mpId={mpId}
        resultsLabels={resultsLabels}
        facts={facts}
        lobbySettings={lobbySettings}
        roundSettings={roundSettings}
        editionSettings={editionSettings}
        ircChannel={ircChannel}
        sendSetRules={sendSetRules}
        banchoLobbyName={banchoLobbyName}
        channelState={channelState}
        sendCommand={sendCommand}
      />

      <div className="ref-match-layout__bento">
        <div className="ref-match-layout__side">
          <MatchStateRail
            t={t}
            draft={draft}
            rules={{ ...editionSettings, ...roundSettings, ...lobbySettings }}
            redTeamName={redTeamName}
            blueTeamName={blueTeamName}
            beatmaps={beatmaps}
            ircChannel={ircChannel}
            onSendCommand={sendCommand}
          />
          <div className="ref-match-layout__irc">
            <IrcPanel
              t={t}
              irc={irc}
              defaultChannel={ircChannel ?? "BanchoBot"}
              onSendMessage={sendCommand}
              onJoinChannel={onJoinChannel}
            />
          </div>
        </div>
        <MatchSheet
          toolbar={{
            matchIndexNum,
            t,
            redTeamName,
            draft,
            blueTeamName,
            mpId,
            creatingLobby,
            handleCreateLobby,
            skipDraft,
            lobbyFinished,
            setEndMatchOpen,
          }}
          setup={{
            t,
            draft,
            editionSettings,
            roundSettings,
            lobbySettings,
            redTeamName,
            blueTeamName,
            beatmaps,
            ircChannel,
            sendCommand,
            isQualifier,
            qualifierTeamColumns,
            h2hTeamColumns,
            teams,
            channelState,
            remote,
            lobbyId,
            qc,
            autoLoadOnPick: draftActions.autoLoadOnPick,
            setAutoLoadOnPick: draftActions.setAutoLoadOnPick,
            facts,
            lobbyFinished,
            matchId,
          }}
          draftPanel={{
            redTeamName,
            blueTeamName,
            mpId,
            draft,
            beatmaps,
            draftBusy: draftActions.draftBusy,
            mapWinners,
            protectsPerTeam: facts.protectsPerTeam ?? 1,
            rollOutcome: facts.rollOutcome,
            onStartWithSide: draftActions.handleDraftStartWithSide,
            onChoice: draftActions.handleDraftChoice,
            onDraftStep: draftActions.handleDraftStep,
            onDraftMap: draftActions.handleDraftMap,
            onDraftPlay: draftActions.handleDraftPlay,
          }}
        />
      </div>

      <MatchWorkspaceDialogs
        t={t}
        endMatchOpen={endMatchOpen}
        endMatchBusy={endMatchBusy}
        setEndMatchOpen={setEndMatchOpen}
        onEndMatch={handleEndMatch}
        ircNeededOpen={ircNeededOpen}
        setIrcNeededOpen={setIrcNeededOpen}
        onOpenIrcConfig={onOpenIrcConfig}
      />
    </div>
  )
}
