import {
  activeDraftStep,
  editionMatchIndex,
  forcedRollChoice,
  formatBanchoLobbyName,
  mpCommands,
  mpLinkFor,
  gamemodeIndex,
  mapWinnersFromScores,
  mpMapBlock,
  readMatchMeta,
  readNodeDraft,
  refereeRulesFacts,
  resolveBroadcastTemplates,
  timerSecondsForDraftStep,
  type DraftSide,
  type ResultsLabels,
  type RollChoice,
} from "@osutourney/contracts"
import { Badge, Button, Panel, Text, Toolbar } from "@osutourney/ui"
import { IconFlag, IconPlayerPlay, IconPlus } from "@tabler/icons-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { IrcStoreState } from "../../lib/irc-bridge"
import {
  claimCreatedLobby,
  expectCreatedLobby,
  forgetCreatedLobby,
} from "../../lib/pending-lobby"
import {
  broadcastTournamentLabel,
  editionAbbreviation,
} from "../../lib/osu-staff"
import {
  beatmapOsuId,
  playerOsuUsername,
  rosterDiscordMentions,
  type RefereeRemoteClient,
  type RemoteBeatmap,
  type RemoteLobby,
  type StaffEdition,
} from "../../lib/remote-api"
import { roundDraftRules } from "../../lib/round-draft-rules"
import { IrcPanel } from "../irc/irc-panel"
import { BroadcastStrip } from "./broadcast-strip"
import { DraftHelperBar } from "./draft-helper-bar"
import { LobbyControlsBar } from "./lobby-controls-bar"
import { MappoolPanel } from "./mappool-panel"
import { MatchStateRail } from "./match-state-rail"
import { MatchTeamsPanel } from "./match-teams-panel"
import { skipDraftForFormat } from "./draft-ui-helpers"
import { ConfirmActionDialog } from "./confirm-action-dialog"
import { RefereeRulesPanel } from "./referee-rules-panel"
import { RefereeSheetPanel } from "./referee-sheet-panel"
import { WbdConfirm } from "./wbd-confirm"

type MatchFlowStep = "setup" | "draft"

export type OpenMatchTab = {
  lobby: RemoteLobby
  edition: StaffEdition
  ircChannel: string | null
}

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
  const lobbyId = String(tab.lobby.id)
  const editionId = String(tab.edition.id)
  const [creatingLobbyId, setCreatingLobbyId] = useState<string | null>(null)
  const creatingLobby = creatingLobbyId === lobbyId
  const [draftBusy, setDraftBusy] = useState(false)
  const [flowStep, setFlowStep] = useState<MatchFlowStep>("setup")
  const [autoLoadOnPick, setAutoLoadOnPick] = useState(true)
  const [endMatchOpen, setEndMatchOpen] = useState(false)
  const [endMatchBusy, setEndMatchBusy] = useState(false)
  const [ircNeededOpen, setIrcNeededOpen] = useState(false)

  const lobbyQuery = useQuery({
    queryKey: ["ref-lobby", lobbyId],
    queryFn: () => remote.getLobby(lobbyId),
    initialData: tab.lobby,
  })

  const draftQuery = useQuery({
    queryKey: ["ref-lobby-draft", lobbyId],
    queryFn: () => remote.getLobbyDraft(lobbyId),
  })

  const editionQuery = useQuery({
    queryKey: ["ref-edition", editionId],
    queryFn: () => remote.getEdition(editionId),
    initialData: tab.edition,
  })

  const roundsQuery = useQuery({
    queryKey: ["ref-rounds", editionId],
    queryFn: () => remote.listRounds(editionId),
  })

  const matchId = lobbyQuery.data?.match_id ?? lobbyQuery.data?.matchId
  const matchQuery = useQuery({
    queryKey: ["ref-match", String(matchId ?? "")],
    queryFn: () => remote.getMatch(String(matchId)),
    enabled: matchId != null,
  })

  const homeTeamId = matchQuery.data?.home_team_id
  const awayTeamId = matchQuery.data?.away_team_id

  const mapScoresQuery = useQuery({
    queryKey: ["ref-match-scores", String(matchId ?? "")],
    queryFn: () => remote.listMatchScores(String(matchId)),
    enabled: matchId != null,
  })

  const mapWinners = useMemo(
    () => mapWinnersFromScores(
      Array.isArray(mapScoresQuery.data) ? mapScoresQuery.data : [],
      homeTeamId,
      awayTeamId,
    ),
    [mapScoresQuery.data, homeTeamId, awayTeamId],
  )

  async function runDraftAction(
    job: () => Promise<unknown>,
    extraInvalidations?: () => void,
  ) {
    setDraftBusy(true)
    try {
      await job()
      void qc.invalidateQueries({ queryKey: ["ref-lobby-draft", lobbyId] })
      extraInvalidations?.()
    } finally {
      setDraftBusy(false)
    }
  }

  const teamsQuery = useQuery({
    queryKey: ["edition-teams", editionId],
    queryFn: () => remote.listTeams(editionId),
  })

  const playersQuery = useQuery({
    queryKey: ["edition-players", editionId],
    queryFn: () => remote.listPlayers(editionId),
  })

  const mappoolsQuery = useQuery({
    queryKey: ["edition-mappools", editionId],
    queryFn: () => remote.listMappools(editionId),
  })

  const draft = readNodeDraft(draftQuery.data)
  const edition = editionQuery.data ?? tab.edition
  const lobby = lobbyQuery.data ?? tab.lobby
  const roundId = String(
    matchQuery.data?.round_id ?? lobby.round_id ?? lobby.roundId ?? "",
  )
  const round =
    (roundsQuery.data ?? []).find((r) => String(r.id) === roundId) ?? null

  const targetMappoolId =
    draft?.mappool_id ??
    round?.mappool_id ??
    (round?.settings as Record<string, unknown> | undefined)?.mappool_id ??
    mappoolsQuery.data?.find(
      (mp) => roundId && String(mp.round_id) === roundId,
    )?.id ??
    mappoolsQuery.data?.[0]?.id

  const mappoolDetailQuery = useQuery({
    queryKey: ["mappool-detail", String(targetMappoolId ?? "")],
    queryFn: () => remote.getMappool(String(targetMappoolId)),
    enabled: targetMappoolId != null,
  })

  // Realtime: invalidate lobby/draft when the lobby room emits
  useEffect(() => {
    const numericId = Number(lobbyId)
    if (!Number.isFinite(numericId) || numericId <= 0) return

    const socket = remote.connectRealtime(accessToken || undefined)
    const invalidate = () => {
      void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] })
      void qc.invalidateQueries({ queryKey: ["ref-lobby-draft", lobbyId] })
      if (matchId != null) {
        void qc.invalidateQueries({ queryKey: ["ref-match", String(matchId)] })
        void qc.invalidateQueries({ queryKey: ["ref-match-scores", String(matchId)] })
      }
    }

    let retry: ReturnType<typeof setTimeout> | undefined
    socket.on("connect", () => {
      // Whatever happened while disconnected was not received.
      void remote.subscribeLobbyRoom(socket, numericId).then(invalidate)
    })
    socket.on("disconnect", (reason) => {
      if (reason !== "io server disconnect") return
      // Expired token: reading again renews it, which opens a new connection. Otherwise retry this one.
      invalidate()
      retry = setTimeout(() => socket.connect(), 5_000)
    })
    socket.onAny(() => invalidate())
    socket.connect()

    return () => {
      clearTimeout(retry)
      void remote.unsubscribeLobbyRoom(socket, numericId).catch(() => undefined)
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [accessToken, lobbyId, matchId, qc, remote])

  // Auto-bind newly created MP lobby from BanchoBot ack
  useEffect(() => {
    const created = irc.lastCreatedMp
    if (!created || !claimCreatedLobby(lobbyId, created)) return
    setCreatingLobbyId(null)

    onBindMpChannel(lobbyId, created.mpId)
    void onJoinChannel(created.channel)
    remote.patchLobby(lobbyId, { externalId: created.mpId }).then(
      () => void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] }),
      (error: unknown) => console.warn("Referee could not save the room of the match:", error),
    )
    void sendSetRules(created.channel)
    void onSendCommand(created.channel, mpCommands.settings())
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bind once per Bancho create ack
  }, [irc.lastCreatedMp, lobbyId, onBindMpChannel, onJoinChannel, onSendCommand, qc, remote])

  const mpId =
    (tab.ircChannel?.startsWith("#mp_") ? tab.ircChannel.slice(4) : null) ??
    (lobby.externalId ? String(lobby.externalId) : null) ??
    (lobby.external_id ? String(lobby.external_id) : null)

  const ircChannel = mpId ? `#mp_${mpId}` : tab.ircChannel
  const channelState = ircChannel ? irc.channels[ircChannel.toLowerCase()] : undefined

  const teams = teamsQuery.data ?? []
  const players = playersQuery.data ?? []
  const redTeam = teams.find((tm) => String(tm.id) === String(homeTeamId))
  const blueTeam = teams.find((tm) => String(tm.id) === String(awayTeamId))
  const redTeamName = redTeam?.name ?? t("teamRed")
  const blueTeamName = blueTeam?.name ?? t("teamBlue")
  const homeSeed =
    typeof redTeam?.seed === "number" && redTeam.seed > 0 ? Math.floor(redTeam.seed) : null
  const awaySeed =
    typeof blueTeam?.seed === "number" && blueTeam.seed > 0 ? Math.floor(blueTeam.seed) : null

  const redRoster = redTeam
    ? players.filter((p) => String(p.team_id) === String(redTeam.id))
    : []
  const blueRoster = blueTeam
    ? players.filter((p) => String(p.team_id) === String(blueTeam.id))
    : []

  const beatmaps: RemoteBeatmap[] = mappoolDetailQuery.data?.beatmaps ?? []
  const editionSettings = (edition.settings ?? {}) as Record<string, unknown>
  const lobbySettings = (lobby.settings ?? {}) as Record<string, unknown>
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
  const qualifierTeamIds = useMemo(() => {
    const raw = lobbySettings.team_ids
    if (!Array.isArray(raw)) return [] as string[]
    return raw.map((id) => String(id)).filter(Boolean)
  }, [lobbySettings.team_ids])
  const qualifierTeamColumns = useMemo(
    () =>
      qualifierTeamIds.map((id) => {
        const team = teams.find((tm) => String(tm.id) === id)
        return {
          id,
          name: team?.name ?? id,
          side: null as "red" | "blue" | null,
          roster: players.filter((p) => String(p.team_id) === id),
          canRemove: true,
        }
      }),
    [qualifierTeamIds, teams, players],
  )
  const h2hTeamColumns = useMemo(
    () => [
      {
        id: homeTeamId != null ? String(homeTeamId) : "red",
        name: redTeamName,
        side: "red" as const,
        roster: redRoster,
        canRemove: false,
      },
      {
        id: awayTeamId != null ? String(awayTeamId) : "blue",
        name: blueTeamName,
        side: "blue" as const,
        roster: blueRoster,
        canRemove: false,
      },
    ],
    [homeTeamId, awayTeamId, redTeamName, blueTeamName, redRoster, blueRoster],
  )
  const [teamsBusy, setTeamsBusy] = useState(false)
  const lobbyStatus = String(lobby.status ?? "")
  const lobbyFinished =
    lobbyStatus === "finished" ||
    lobbyStatus === "completed" ||
    lobbyStatus === "closed" ||
    lobbyStatus === "forfeit"
  const meta = readMatchMeta(matchQuery.data?.result)
  const broadcastTemplates = resolveBroadcastTemplates(
    editionSettings.match_rules ?? editionSettings.matchRules,
    roundSettings,
    lobbySettings,
    meta,
  )
  const abbr = editionAbbreviation(edition as Record<string, unknown>)
  const banchoLobbyName =
    redTeam && blueTeam
      ? formatBanchoLobbyName({
          abbreviation: abbr,
          home: redTeamName,
          away: blueTeamName,
        })
      : lobby.name || formatBanchoLobbyName({ abbreviation: abbr, home: "Red", away: "Blue" })

  const tournamentLabel = broadcastTournamentLabel(
    String(edition.tournamentName ?? edition.tournament_name ?? ""),
    String(edition.name ?? edition.edition_name ?? ""),
  )
  const stageLabel = String(round?.name ?? "")
  const scheduledAt = lobby.scheduledAt ?? lobby.scheduled_at
  const when = typeof scheduledAt === "string" ? scheduledAt : undefined
  const inviteHint = useMemo(() => {
    const mentions = rosterDiscordMentions(
      isQualifier
        ? qualifierTeamColumns.flatMap((col) => col.roster)
        : [...redRoster, ...blueRoster],
    )
    return mentions || undefined
  }, [isQualifier, qualifierTeamColumns, redRoster, blueRoster])

  const resultsLabels: ResultsLabels = {
    protects: t("rundownProtects"),
    bans: t("rundownBans"),
    rundown: t("rundownPicks"),
    winner: t("resultsWinner"),
    mpLink: t("resultsMpLink"),
    informative: t("resultsInformative"),
    pickedBy: t("resultsPickedBy"),
  }

  const sheetSteps: { id: MatchFlowStep; label: string }[] = [
    { id: "setup", label: t("flowSetup") },
    ...(!skipDraft ? [{ id: "draft" as const, label: t("flowDraft") }] : []),
  ]

  async function handleEndMatch() {
    setEndMatchBusy(true)
    try {
      if (ircChannel) {
        if (!requireIrc()) return
        await onSendCommand(ircChannel, mpCommands.close())
      }
      await remote.closeLobby(lobbyId, true)
      void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] })
      if (matchId != null) {
        void qc.invalidateQueries({ queryKey: ["ref-match", String(matchId)] })
      }
      setEndMatchOpen(false)
    } finally {
      setEndMatchBusy(false)
    }
  }

  function requireIrc(): boolean {
    if (irc.connected) return true
    setIrcNeededOpen(true)
    return false
  }

  async function sendCommand(channel: string, command: string) {
    if (!requireIrc()) return
    await onSendCommand(channel, command)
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

  async function handleCreateLobby() {
    if (!requireIrc()) return
    setCreatingLobbyId(lobbyId)
    expectCreatedLobby(lobbyId, banchoLobbyName)
    try {
      await onSendCommand("BanchoBot", mpCommands.make(banchoLobbyName))
    } catch (error) {
      forgetCreatedLobby(lobbyId)
      setCreatingLobbyId(null)
      console.warn("Referee could not ask for a room:", error)
    }
  }

  async function handleDraftStartWithSide(side: DraftSide) {
    const homeId = homeTeamId != null ? String(homeTeamId) : ""
    const awayId = awayTeamId != null ? String(awayTeamId) : ""
    await runDraftAction(async () => {
      if (!draft) {
        if (homeId && awayId) {
          await remote.patchDraftSides(lobbyId, {
            red_team_id: homeId,
            blue_team_id: awayId,
          })
        }
        await remote.draftAction(lobbyId, "start", {
          mode: "manual",
          ...(targetMappoolId != null ? { mappool_id: Number(targetMappoolId) } : {}),
          rules: roundDraftRules(
            round as Record<string, unknown> | null,
            editionSettings,
          ),
        })
      }
      await remote.draftAction(lobbyId, "roll", {
        red: side === "red" ? 100 : 0,
        blue: side === "blue" ? 100 : 0,
      })
      const forced = forcedRollChoice(facts.rollOutcome)
      if (forced) {
        await remote.draftAction(lobbyId, "choice", { choice: forced })
      }
    })
  }

  async function handleDraftChoice(choice: RollChoice) {
    await runDraftAction(() => remote.draftAction(lobbyId, "choice", { choice }))
  }

  async function handleDraftMap(
    action: "protect" | "ban" | "pick",
    side: DraftSide,
    bm: RemoteBeatmap,
  ) {
    await runDraftAction(async () => {
      await remote.draftAction(lobbyId, action, {
        side,
        beatmap_id: Number(beatmapOsuId(bm)),
        slot: bm.slot,
      })
    })
    if (action === "pick" && autoLoadOnPick && ircChannel) {
      const timerSec = timerSecondsForDraftStep("pick", facts.timers, facts.timers.pickSec ?? 90)
      const lines = mpMapBlock({
        beatmapId: beatmapOsuId(bm),
        slot: bm.slot,
        timerSeconds: timerSec,
        mode: gamemodeIndex(bm.gamemode),
      }).split("\n")
      for (const line of lines) await sendCommand(ircChannel, line)
    }
  }

  const teamOf = (side: DraftSide) => (side === "red" ? redTeamName : blueTeamName)
  const slotOf = (entry: { side?: DraftSide; slot?: string | null; beatmap_id?: number | null }) =>
    entry.slot ?? String(entry.beatmap_id ?? "?")

  // If draft was removed (qualifier), stay on setup.
  const activeSheetStep: MatchFlowStep =
    flowStep === "draft" && !skipDraft ? "draft" : "setup"

  const matchIndexNum = editionMatchIndex(
    null,
    matchQuery.data as Record<string, unknown> | undefined,
    lobby as Record<string, unknown>,
  )

  const sheetBody = (
    <div className="ref-match-layout__sheet">
      <Panel>
        <Panel.Body>
          <Toolbar className="ref-match-layout__actions">
            {matchIndexNum != null ? (
              <Badge variant="secondary" className="ref-match-card__index">
                {t("matchIndexBadge").replace("{n}", String(matchIndexNum))}
              </Badge>
            ) : null}
            <Text style={{ fontWeight: 700, fontSize: "1rem" }}>
              {redTeamName} ({draft?.score.red ?? 0}) vs ({draft?.score.blue ?? 0}){" "}
              {blueTeamName}
            </Text>
            {mpId ? (
              <Badge>{mpLinkFor(mpId)}</Badge>
            ) : (
              <Button
                size="sm"
                loading={creatingLobby}
                title="!mp make"
                onClick={() => void handleCreateLobby()}
              >
                <IconPlus size={15} />
                <span>{creatingLobby ? t("creatingLobby") : t("createLobbyBtn")}</span>
              </Button>
            )}
            {!skipDraft ? (
              <Button size="sm" variant="secondary" onClick={() => setFlowStep("draft")}>
                <IconPlayerPlay size={15} />
                <span>{t("goToDraft")}</span>
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="destructive"
              disabled={lobbyFinished}
              onClick={() => setEndMatchOpen(true)}
            >
              <IconFlag size={15} />
              <span>{t("endMatch")}</span>
            </Button>
          </Toolbar>
        </Panel.Body>
      </Panel>

      {sheetSteps.length > 1 ? (
        <Toolbar className="ref-match-layout__sheet-tabs" aria-label={t("flowTitle")}>
          {sheetSteps.map((item) => (
            <Button
              key={item.id}
              size="sm"
              variant={activeSheetStep === item.id ? "secondary" : "ghost"}
              onClick={() => setFlowStep(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </Toolbar>
      ) : null}

      {activeSheetStep === "setup" ? (
        <>
          <DraftHelperBar
            t={t}
            draft={draft}
            rules={{ ...editionSettings, ...roundSettings, ...lobbySettings }}
            redTeamName={redTeamName}
            blueTeamName={blueTeamName}
            beatmaps={beatmaps}
            ircChannel={ircChannel}
            onSendCommand={sendCommand}
          />

          <MatchTeamsPanel
            t={t}
            teams={isQualifier ? qualifierTeamColumns : h2hTeamColumns}
            allEditionTeams={teams}
            slots={channelState?.slots ?? []}
            ircChannel={ircChannel}
            qualifier={isQualifier}
            busy={teamsBusy}
            onSendCommand={sendCommand}
            onAddTeam={
              isQualifier
                ? async (teamId) => {
                    setTeamsBusy(true)
                    try {
                      await remote.addLobbyTeam(lobbyId, teamId)
                      void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] })
                    } finally {
                      setTeamsBusy(false)
                    }
                  }
                : undefined
            }
            onRemoveTeam={
              isQualifier
                ? async (teamId) => {
                    setTeamsBusy(true)
                    try {
                      await remote.removeLobbyTeam(lobbyId, teamId)
                      void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] })
                    } finally {
                      setTeamsBusy(false)
                    }
                  }
                : undefined
            }
          />

          <MappoolPanel
            t={t}
            beatmaps={beatmaps}
            draft={draft}
            redTeamName={redTeamName}
            blueTeamName={blueTeamName}
            ircChannel={ircChannel}
            autoLoadOnPick={autoLoadOnPick}
            onAutoLoadOnPickChange={setAutoLoadOnPick}
            pickTimerSeconds={timerSecondsForDraftStep(
              activeDraftStep(draft)?.type,
              facts.timers,
              facts.timers.pickSec ?? 90,
            )}
            onSendCommand={sendCommand}
          />

          {!lobbyFinished ? (
            <Panel>
              <Panel.Body>
                <WbdConfirm
                  t={t}
                  redTeamName={redTeamName}
                  blueTeamName={blueTeamName}
                  onConfirm={async (winner) => {
                    const loserSide = winner === "home" ? "away" : "home"
                    await remote.forfeitLobby(lobbyId, { side: loserSide })
                    void qc.invalidateQueries({ queryKey: ["ref-lobby", lobbyId] })
                    if (matchId != null) {
                      void qc.invalidateQueries({ queryKey: ["ref-match", String(matchId)] })
                    }
                  }}
                />
              </Panel.Body>
            </Panel>
          ) : null}
        </>
      ) : null}

      {activeSheetStep === "draft" && !skipDraft ? (
        <RefereeSheetPanel
          t={t}
          flowStep="draft"
          redTeamName={redTeamName}
          blueTeamName={blueTeamName}
          mpId={mpId}
          draft={draft}
          beatmaps={beatmaps}
          draftBusy={draftBusy}
          mapWinners={mapWinners}
          protectsPerTeam={facts.protectsPerTeam ?? 1}
          rollOutcome={facts.rollOutcome}
          onStartWithSide={handleDraftStartWithSide}
          onChoice={handleDraftChoice}
          onDraftStep={(action) => runDraftAction(() => remote.draftAction(lobbyId, action))}
          onDraftMap={handleDraftMap}
          onDraftPlay={(winner) =>
            void runDraftAction(
              () => remote.draftAction(lobbyId, "play", { winner }),
              () => {
                if (matchId != null) {
                  void qc.invalidateQueries({
                    queryKey: ["ref-match-scores", String(matchId)],
                  })
                }
              },
            )
          }
        />
      ) : null}
    </div>
  )

  return (
    <div className="ref-match-layout">
      <div className="ref-match-layout__span">
        <BroadcastStrip
          t={t}
          stream={{
            tournament: tournamentLabel,
            stage: stageLabel || undefined,
            home: redTeamName,
            away: blueTeamName,
            homeSeed,
            awaySeed,
            eventLabel: meta.eventLabel ?? undefined,
            streamUrl: meta.streamUrl ?? undefined,
            when,
            inviteHint,
            templates: broadcastTemplates,
          }}
          results={{
            home: redTeamName,
            away: blueTeamName,
            homeScore: draft?.score.red ?? 0,
            awayScore: draft?.score.blue ?? 0,
            winner:
              (draft?.score.red ?? 0) === (draft?.score.blue ?? 0)
                ? undefined
                : (draft?.score.red ?? 0) > (draft?.score.blue ?? 0)
                  ? redTeamName
                  : blueTeamName,
            protects: draft?.protects.map((e) => ({
              team: teamOf(e.side ?? "red"),
              map: slotOf(e),
            })),
            bans: draft?.bans.map((e) => ({
              team: teamOf(e.side ?? "red"),
              map: slotOf(e),
            })),
            maps: draft?.picks.map((e) => ({
              slot: slotOf(e),
              pickedBy: teamOf(e.side ?? "red"),
            })),
            mpLink: mpId ? mpLinkFor(mpId) : undefined,
          }}
          labels={resultsLabels}
          showResults={facts.format !== "qualifier"}
        />
        <RefereeRulesPanel
          t={t}
          draft={draft}
          lobbySettings={lobbySettings}
          roundSettings={roundSettings}
          editionSettings={editionSettings}
          setRulesDisabled={!ircChannel}
          onSetRules={async () => {
            if (!ircChannel) return
            await sendSetRules(ircChannel)
          }}
        />
        <LobbyControlsBar
          t={t}
          lobbyName={banchoLobbyName}
          ircChannel={ircChannel}
          channelState={channelState}
          preferredTimerSec={timerSecondsForDraftStep(
            activeDraftStep(draft)?.type,
            facts.timers,
            90,
          )}
          onSendCommand={sendCommand}
        />
      </div>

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
        {sheetBody}
      </div>

      <ConfirmActionDialog
        open={endMatchOpen}
        title={t("endMatchConfirmTitle")}
        body={t("endMatchConfirmBody")}
        cancelLabel={t("cancel")}
        confirmLabel={t("endMatch")}
        busy={endMatchBusy}
        onOpenChange={setEndMatchOpen}
        onConfirm={handleEndMatch}
      />

      <ConfirmActionDialog
        open={ircNeededOpen}
        title={t("ircNeededTitle")}
        body={t("ircNeededBody")}
        cancelLabel={t("cancel")}
        confirmLabel={t("ircNeededOpen")}
        confirmVariant="secondary"
        onOpenChange={setIrcNeededOpen}
        onConfirm={() => {
          setIrcNeededOpen(false)
          onOpenIrcConfig()
        }}
      />
    </div>
  )
}
