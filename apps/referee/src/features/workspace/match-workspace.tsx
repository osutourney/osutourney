import { resolveBroadcastTemplates } from '@osutourney/contracts/broadcast-templates';
import { editionMatchIndex, readMatchMeta } from '@osutourney/contracts/match-meta';
import type { DraftSide } from '@osutourney/rules/node-draft';
import { mpCommands, mpLinkFor } from '@osutourney/rules/referee-helpers';
import { resultsMapLookup, resultsMessage } from '@osutourney/rules/results-message';
import { refereeRulesFacts, timerSecondsForDraftStep } from '@osutourney/rules/referee-rules-facts';
import { activeDraftStep } from '@osutourney/rules/node-draft';
import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { IrcStoreState } from "../../lib/irc-bridge"
import type { OpenMatchTab } from "../../lib/match-tabs"
import {
  broadcastTournamentLabel,
  editionAbbreviation,
} from "../../lib/osu-staff"
import { type RefereeRemoteClient, type RemoteBeatmap } from '../../lib/remote-api';
import { Button, MatchClock, Panel, type DraftTeams } from "@osutourney/ui"
import { IconFlag } from "@tabler/icons-react"
import { IrcPanel } from "../irc/irc-panel"
import { MatchStateRail } from "./match-state-rail"
import { skipDraftForFormat } from "./draft-ui-helpers"
import { MatchSheet } from "./match-sheet"
import { banchoLobbyNameFor, isLobbyFinished, resolveMpId } from "./match-view"
import { MatchWorkspaceDialogs } from "./match-workspace-dialogs"
import { matchClockLabels } from "./draft-labels"
import { MappoolPanel } from "./mappool-panel"
import { LocalMatchNotices, RemoteMatchNotices } from "./match-notices"
import { asRecord } from "@osutourney/contracts/json"
import { isLocalEditionId } from "../../lib/local/client"
import { useDraftActions } from "./use-draft-actions"
import { useMatchCountdown } from "./use-match-countdown"
import { useEndMatch } from "./use-end-match"
import { useIrcGuard } from "./use-irc-guard"
import { useLobbyCreation } from "./use-lobby-creation"
import { useLobbyRealtime } from "./use-lobby-realtime"
import { useMatchData } from "./use-match-data"
import { useMatchTeams } from "./use-match-teams"
import { workspaceBroadcastParts } from './workspace-broadcast';
import { WorkspaceMatchToolbar } from './workspace-match-toolbar';
import { WorkspaceScores } from './workspace-scores';
import type { MatchFlowStep } from './match-flow-step';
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
    redLogo,
    blueLogo,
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

  const { ircNeededOpen, setIrcNeededOpen, requireIrc, sendCommand: guardedSend } = useIrcGuard(
    irc.connected,
    onSendCommand,
  )
  const countdown = useMatchCountdown()
  async function sendCommand(channel: string, command: string) {
    await guardedSend(channel, command)
    if (irc.connected) countdown.track(command)
  }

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

  const [chosenStep, setChosenStep] = useState<MatchFlowStep | null>(null)
  useEffect(() => setChosenStep(null), [lobbyId])
  const resolveReachedStep = (): MatchFlowStep => {
    if (lobbyFinished || draft?.status === "finished") return "finish"
    if (!mpId || skipDraft) return "setup"
    return "draft"
  }
  const reachedStep = resolveReachedStep()
  const onDraftStepView = (chosenStep ?? reachedStep) === "draft"
  const draftTeams: DraftTeams = {
    red: { name: redTeamName, logo: redLogo },
    blue: { name: blueTeamName, logo: blueLogo },
  }
  const stepSeconds = timerSecondsForDraftStep(activeDraftStep(draft)?.type, facts.timers, 90)
  async function sendToLobby(command: string) {
    if (ircChannel) await sendCommand(ircChannel, command)
  }
  const clock = (
    <MatchClock
      labels={matchClockLabels(t)}
      chooseSeconds={stepSeconds}
      running={countdown.running}
      disabled={!ircChannel}
      onTimer={(seconds) => sendToLobby(mpCommands.timer(seconds))}
      onStart={(seconds) => sendToLobby(mpCommands.start(seconds))}
      onCancel={() => sendToLobby(mpCommands.aborttimer())}
    />
  )
  const matchNotices = () => {
    if (isQualifier) return null
    if (!isLocalEditionId(String(edition.id))) {
      return <RemoteMatchNotices t={t} editionId={String(edition.id)} remote={remote} matchId={String(matchId ?? "")} />
    }
    return (
      <LocalMatchNotices
        t={t}
        editionId={String(edition.id)}
        input={{
          title: tournamentLabel,
          stage: stageLabel || undefined,
          number: matchIndexNum ?? undefined,
          home: redTeamName,
          away: blueTeamName,
          draft,
          mapOf: resultsMapLookup(beatmaps),
          mpLink: mpId ? mpLinkFor(mpId) : undefined,
        }}
      />
    )
  }
  const parts = workspaceBroadcastParts({
    t,
    tournamentLabel,
    stageLabel,
    redTeamName,
    blueTeamName,
    homeSeed,
    awaySeed,
    meta,
    when,
    inviteHint,
    broadcastTemplates,
    draft,
    notices: matchNotices(),
    facts,
    lobbySettings,
    roundSettings,
    editionSettings,
    ircChannel,
    sendSetRules,
    banchoLobbyName,
    channelState,
    sendCommand,
    clock: onDraftStepView ? null : clock,
  })
  const importScores = remote.importScores

  return (
    <div className="ref-match-layout">

      <WorkspaceMatchToolbar
        matchIndexNum={matchIndexNum}
        t={t}
        redTeamName={redTeamName}
        draft={draft}
        blueTeamName={blueTeamName}
        mpId={mpId}
        creatingLobby={creatingLobby}
        handleCreateLobby={handleCreateLobby}
      />

      <div className="ref-match-layout__bento">
        <div className="ref-match-layout__side">
          {onDraftStepView ? (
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
          ) : null}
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
          skipDraft={skipDraft}
          reached={reachedStep}
          chosen={chosenStep}
          onChoose={setChosenStep}
          controls={parts.controls}
          rules={parts.rules}
          broadcast={parts.broadcast}
          scores={
            importScores ? (
              <WorkspaceScores
                key={lobbyId}
                t={t}
                defaultMp={mpId ?? ""}
                onImport={async (body) => {
                  await importScores(lobbyId, body)
                  void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] })
                  void qc.invalidateQueries({ queryKey: ["ref-match", lobbyId] })
                }}
              />
            ) : null
          }
          finish={
            <Panel>
              <Panel.Body>
                <Button variant="destructive" disabled={lobbyFinished} onClick={() => setEndMatchOpen(true)}>
                  <IconFlag size={15} aria-hidden />
                  <span>{t("endMatch")}</span>
                </Button>
              </Panel.Body>
            </Panel>
          }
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
            draftTeams,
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
            draft,
            beatmaps,
            teams: draftTeams,
            busy: draftActions.draftBusy,
            mapWinners,
            protectsPerTeam: facts.protectsPerTeam ?? 1,
            rollOutcome: facts.rollOutcome,
            clock,
            stepSeconds,
            ircChannel,
            onSendCommand: sendCommand,
            mappool: (choice) => (
              <MappoolPanel
                t={t}
                beatmaps={beatmaps}
                draft={draft}
                teams={draftTeams}
                choice={choice}
                ircChannel={ircChannel}
                autoLoadOnPick={draftActions.autoLoadOnPick}
                onAutoLoadOnPickChange={draftActions.setAutoLoadOnPick}
                pickTimerSeconds={stepSeconds}
                onSendCommand={sendCommand}
              />
            ),
            onStartWithSide: draftActions.handleDraftStartWithSide,
            onChoice: draftActions.handleDraftChoice,
            onStep: draftActions.handleDraftStep,
            onMap: draftActions.handleDraftMap,
            onPlay: draftActions.handleDraftPlay,
            onEdit: draftActions.handleDraftEdit,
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
