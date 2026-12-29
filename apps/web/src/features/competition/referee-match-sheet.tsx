"use client"

import { resolveBroadcastTemplates } from '@osutourney/contracts/broadcast-templates';
import {
  availableMapSlots,
  draftChatPrompt,
  formatBanchoLobbyName,
  matchLiveStateText,
  mpCommands,
  mpLinkFor,
  resultsCopypasta,
  type ResultsLabels,
} from '@osutourney/contracts/referee-helpers';
import { formatBestOfLabel, timerSecondsForDraftStep } from '@osutourney/contracts/referee-rules-facts';
import { Panel, Text, StepButton, Steps } from '@osutourney/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from "react"
import { LobbyImportScores } from "@/features/competition/lobby-import-scores"
import { RefereeStateRail } from "@/components/referee-state-rail"
import { roundDraftRules, useRoundPool } from "@/features/competition/round-pool"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { addLobbyTeam, draftAction, forfeitLobby, patchDraftSides, patchLobby, removeLobbyTeam } from '@/features/competition/api';
import {
  forcedRollChoice,
  lobbyStaffIds,
  parseOsuMatchId,
  type DraftEntry,
  type RollChoice,
  type DraftSide,
} from '@/features/competition/node-utils';
import { type PoolMap } from "@/features/competition/pool-maps"
import { useAuth } from "@/features/auth/auth-provider"
import { useEditionTimezone } from "@/features/dashboard/use-edition-timezone"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord, asRecordArray } from "@/lib/format-record"
import { toEntityId } from "@/lib/public-id"
import { EditionDateTime } from "@/components/edition-datetime"
import { formatInTimezone } from "@/lib/tournament-timezone"
import { osuNameOf, normalizeOsuName, broadcastTournamentLabel, idOf, editionMatchIndex } from '@/features/competition/referee-sheet/sheet-model';
import { SheetScoreboard } from '@/features/competition/referee-sheet/sheet-scoreboard';
import { SheetSetupColumn } from '@/features/competition/referee-sheet/sheet-setup-column';
import { SheetDraftColumn } from '@/features/competition/referee-sheet/sheet-draft-column';
import { SheetResultPanel } from '@/features/competition/referee-sheet/sheet-result-panel';
import { useSheetMatch } from '@/features/competition/referee-sheet/use-sheet-match';

export function RefereeMatchSheet({
  lobby,
  lobbyId,
  matchId,
  editionId,
  round: roundProp = null,
  homeId: homeIdProp,
  awayId: awayIdProp,
  teamLabel: teamLabelProp,
  /** Bracket / edition match index (`#N`) — never the DB id. */
  matchIndex: matchIndexProp,
  finished = false,
  onChanged,
  showWbd = true,
}: {
  lobby: Record<string, unknown>
  lobbyId: string
  matchId: string
  editionId: string
  round?: Record<string, unknown> | null
  homeId?: string
  awayId?: string
  teamLabel?: (id: string) => string
  matchIndex?: number | null
  finished?: boolean
  onChanged?: () => void
  showWbd?: boolean
}) {
  const { t, lng } = useSiteI18n()
  const { user } = useAuth()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const timezone = useEditionTimezone(editionId)
  const editionIdNum = toEntityId(editionId)
  const { match, teams, players, staff, edition, tournament, teamName, homeId, awayId, teamLabel, home, away, homeSeed, awaySeed, draft, step, meta, settings, round, facts, slotColors, skipDraft, playersPerSide, mapScoresQuery, mapWinners, closeAdvance } =
    useSheetMatch({ lobby, lobbyId, matchId, editionId, roundProp, homeIdProp, awayIdProp, teamLabelProp, onChanged, t, notify, qc, editionIdNum });
  const side = (entry: DraftEntry) => (entry.side === "red" ? home : away)
  const slotOf = (entry: DraftEntry) => entry.slot ?? String(entry.beatmap_id ?? "?")
  const storedName = String(lobby.name ?? "")
  const editionRow = asRecord(edition.data) ?? {}
  const shortName = String(
    editionRow.shortName
      ?? editionRow.short_name
      ?? settings.shortName
      ?? settings.short_name
      ?? settings.tournament_short
      ?? settings.tournamentShort
      ?? "OT",
  )
  const name =
    home && away && home !== "—" && away !== "—"
      ? formatBanchoLobbyName({ abbreviation: shortName, home, away })
      : storedName || formatBanchoLobbyName({ abbreviation: shortName, home: "Red", away: "Blue" })
  const scheduledAt = lobby.scheduledAt ?? lobby.scheduled_at
  const whenLabel =
    typeof scheduledAt === "string" ? (
      <EditionDateTime value={scheduledAt} timezone={timezone} showZone />
    ) : null
  const when =
    typeof scheduledAt === "string"
      ? `${formatInTimezone(scheduledAt, timezone, undefined, lng)} ${timezone}`
      : undefined
  const mpIdRaw = String(lobby.externalId ?? lobby.external_id ?? "")
  const [mpIdDraft, setMpIdDraft] = useState(mpIdRaw)
  const [setupOpen, setSetupOpen] = useState(!mpIdRaw)
  type MatchFlowStep = "setup" | "draft" | "scores" | "finish"
  const [flowStep, setFlowStep] = useState<MatchFlowStep>("setup")
  useEffect(() => setMpIdDraft(mpIdRaw), [mpIdRaw, lobbyId])
  useEffect(() => {
    if (mpIdRaw) setSetupOpen(false)
  }, [mpIdRaw])

  const { poolId, poolRows, maps, beatmaps, poolLoading, setPoolOverride } = useRoundPool(
    editionId,
    round,
    draft?.mappool_id != null ? String(draft.mappool_id) : undefined,
  )
  useEffect(() => {
    setPoolOverride("")
  }, [lobbyId, setPoolOverride])

  const staffById = useMemo(() => {
    const map = new Map<string, string>()
    for (const member of asRecordArray(staff.data)) {
      const id = idOf(member)
      const uname = osuNameOf(member)
      if (id && uname) map.set(id, uname)
      const uid = String(member.user_id ?? member.userId ?? "")
      if (uid && uname) map.set(uid, uname)
    }
    return map
  }, [staff.data])

  const namesForRole = (role: "referee" | "streamer" | "caster") =>
    lobbyStaffIds(lobby, role)
      .map((id) => staffById.get(id) ?? "")
      .filter(Boolean)

  const rosterRows = (teamId: string) =>
    asRecordArray(players.data).filter(
      (p) => String(p.team_id ?? p.teamId ?? "") === teamId,
    )

  const captainIdOf = (teamId: string) => {
    const team = asRecordArray(teams.data).find((row) => String(row.id) === teamId)
    if (!team) return ""
    return String(team.captain_id ?? team.captainId ?? "")
  }

  const meOsu = normalizeOsuName(String(user?.osuUsername ?? ""))
  const withoutMe = (names: string[]) =>
    meOsu ? names.filter((name) => normalizeOsuName(name) !== meOsu) : names
  const referees = withoutMe(namesForRole("referee"))
  const streamers = withoutMe(namesForRole("streamer"))
  const redRoster = rosterRows(homeId)
  const blueRoster = rosterRows(awayId)
  const redPlayers = redRoster.map(osuNameOf).filter(Boolean)
  const bluePlayers = blueRoster.map(osuNameOf).filter(Boolean)
  const isQualifier = facts.format === "qualifier"
  const qualifierTeamIds = useMemo(() => {
    const raw = settings.team_ids
    if (!Array.isArray(raw)) return [] as string[]
    return raw.map((id) => String(id)).filter(Boolean)
  }, [settings.team_ids])
  const qualifierTeams = useMemo(
    () =>
      qualifierTeamIds.map((id) => ({
        id,
        label: teamLabel(id),
        rows: rosterRows(id),
        captainUserId: captainIdOf(id),
      })),
    // rosterRows/captainIdOf close over players/teams query data
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qualifierTeamIds, players.data, teams.data, teamName],
  )
  const qualifierPlayers = qualifierTeams.flatMap((team) =>
    team.rows.map(osuNameOf).filter(Boolean),
  )
  const allPlayers = isQualifier ? qualifierPlayers : [...redPlayers, ...bluePlayers]
  const homeCaptainId = captainIdOf(homeId)
  const awayCaptainId = captainIdOf(awayId)
  const [addTeamId, setAddTeamId] = useState("")
  const assignedTeamSet = useMemo(() => new Set(qualifierTeamIds), [qualifierTeamIds])
  const addTeamOptions = useMemo(
    () =>
      asRecordArray(teams.data)
        .map((team) => ({
          value: String(team.id),
          label: labelOf(team),
          disabled: assignedTeamSet.has(String(team.id)),
        }))
        .filter((opt) => opt.value),
    [teams.data, assignedTeamSet],
  )
  const addTeamMut = useMutation({
    mutationFn: (teamId: string) => addLobbyTeam(lobbyId, teamId),
    onSuccess: () => {
      notify.success(t("dashboard:lobby.teamAdded"))
      setAddTeamId("")
      void qc.invalidateQueries({ queryKey: ["lobby", lobbyId] })
      onChanged?.()
    },
    onError: (e) => notify.error(e),
  })
  const removeTeamMut = useMutation({
    mutationFn: (teamId: string) => removeLobbyTeam(lobbyId, teamId),
    onSuccess: () => {
      notify.success(t("dashboard:lobby.teamRemoved"))
      void qc.invalidateQueries({ queryKey: ["lobby", lobbyId] })
      onChanged?.()
    },
    onError: (e) => notify.error(e),
  })

  const labels: ResultsLabels = {
    protects: t("dashboard:referee.results.protects"),
    bans: t("dashboard:referee.results.bans"),
    rundown: t("dashboard:referee.results.rundown"),
    winner: t("dashboard:referee.results.winner"),
    mpLink: t("dashboard:referee.results.mpLink"),
    informative: t("dashboard:referee.results.informative"),
    pickedBy: t("dashboard:referee.results.pickedBy"),
  }
  const score = draft?.score ?? { red: 0, blue: 0 }
  const lobbyFinished =
    finished ||
    String(lobby.status ?? "") === "forfeit" ||
    String(lobby.status ?? "") === "closed" ||
    draft?.status === "finished"
  const stageLabel = String(round?.name ?? meta.eventLabel ?? "")
  const matchRow = asRecord(match.data) ?? {}
  const matchNumber = editionMatchIndex(matchIndexProp, matchRow, lobby)
  const editionSettingsRec = asRecord(edition.data?.settings) ?? {}
  const editionMatchRules =
    asRecord(editionSettingsRec.match_rules ?? editionSettingsRec.matchRules) ?? {}
  const broadcastTemplates = resolveBroadcastTemplates(
    editionMatchRules,
    asRecord(round?.settings),
    settings,
    meta,
  )
  const results = resultsCopypasta(
    {
      home,
      away,
      homeSeed,
      awaySeed,
      homeScore: score.red,
      awayScore: score.blue,
      winner: score.red === score.blue ? undefined : score.red > score.blue ? home : away,
      protects: draft?.protects.map((entry) => ({ team: side(entry), map: slotOf(entry) })),
      bans: draft?.bans.map((entry) => ({ team: side(entry), map: slotOf(entry) })),
      maps: draft?.picks.map((entry) => ({ slot: slotOf(entry), pickedBy: side(entry) })),
      mpLink: mpIdRaw ? mpLinkFor(mpIdRaw) : undefined,
      eventLabel: meta.eventLabel ?? undefined,
      stage: stageLabel || undefined,
      matchId: matchNumber,
    },
    labels,
  )
  const lastPick = draft?.picks.at(-1)
  const nextPickTeam =
    step?.type === "pick" && step.side ? (step.side === "red" ? home : away) : undefined
  const available = availableMapSlots({
    poolSlots: maps.map((m) => m.slot),
    usedSlots: [
      ...(draft?.protects ?? []).map((e) => e.slot),
      ...(draft?.bans ?? []).map((e) => e.slot),
      ...(draft?.picks ?? []).map((e) => e.slot),
    ],
  })
  const timerSec = timerSecondsForDraftStep(step?.type, facts.timers, 90)
  const formatLabel = formatBestOfLabel(facts)
  const bestOfNum = facts.bestOf ?? undefined
  const winnerName =
    lobbyFinished && score.red !== score.blue
      ? score.red > score.blue
        ? home
        : away
      : undefined

  const actingTeam =
    step?.side === "red" ? home : step?.side === "blue" ? away : undefined
  const banOrdinal =
    step?.type === "ban" && step.side
      ? (draft?.bans.filter((entry) => entry.side === step.side).length ?? 0) + 1
      : undefined

  /** Spodai Template chat line for the current draft step (protect / ban / pick / win). */
  const chatPrompt =
    winnerName
      ? draftChatPrompt({ kind: "win", team: winnerName, home, away })
      : step?.type === "protect" && actingTeam
        ? draftChatPrompt({ kind: "protect", team: actingTeam, home, away })
        : step?.type === "ban" && actingTeam
          ? draftChatPrompt({
              kind: "ban",
              team: actingTeam,
              home,
              away,
              banOrdinal,
            })
          : step?.type === "tiebreaker"
            ? draftChatPrompt({
                kind: "tiebreaker",
                team: actingTeam ?? home,
                home,
                away,
                homeScore: score.red,
                awayScore: score.blue,
                bestOf: bestOfNum,
              })
            : matchLiveStateText({
                home,
                away,
                homeScore: score.red,
                awayScore: score.blue,
                nextPick: nextPickTeam,
                bestOf: bestOfNum,
                pickSeconds: timerSec,
                availableSlots: available,
                winner: winnerName,
              })

  const tournamentRow = asRecord(tournament.data) ?? {}
  const tournamentName = String(
    settings.tournament_name ??
      tournamentRow.name ??
      tournamentRow.title ??
      "",
  )
  const editionName = String(editionRow.name ?? shortName ?? "")
  const streamInput = {
    tournament: broadcastTournamentLabel(tournamentName, editionName),
    stage: stageLabel || undefined,
    home,
    away,
    homeSeed,
    awaySeed,
    eventLabel: meta.eventLabel ?? undefined,
    streamUrl: meta.streamUrl ?? undefined,
    when,
    templates: broadcastTemplates,
  }
  const lobbySize = Math.max(2, playersPerSide * 2)
  const setCmd = mpCommands.set({
    teamMode: facts.teamModeCode,
    scoreMode: facts.scoreModeCode,
    size: lobbySize,
  })
  const sideLabel = (s?: DraftSide) => (s === "red" ? home : s === "blue" ? away : "—")

  const saveMp = useMutation({
    mutationFn: () => {
      const raw = mpIdDraft.trim()
      if (!raw) return patchLobby(lobbyId, { externalId: null })
      const parsed = parseOsuMatchId(raw)
      if (!parsed) {
        throw new Error(t("dashboard:competitionFlow.import.invalidMp"))
      }
      return patchLobby(lobbyId, { externalId: parsed })
    },
    onSuccess: () => {
      notify.success(t("dashboard:referee.mpLinkSaved"))
      void qc.invalidateQueries({ queryKey: ["lobby", lobbyId] })
      void qc.invalidateQueries({ queryKey: ["lobbies", editionId] })
      onChanged?.()
    },
    onError: (error) => notify.error(error),
  })

  const run = useMutation({
    mutationFn: async (job: {
      action: "start" | "roll" | "choice" | "protect" | "ban" | "pick" | "play" | "undo"
      body?: unknown
      message?: string
    }) => {
      if (job.action === "start" && homeId && awayId) {
        await patchDraftSides(lobbyId, { red_team_id: homeId, blue_team_id: awayId })
      }
      await draftAction(lobbyId, job.action, job.body)
      return job
    },
    onSuccess: (job) => {
      if (job.message) notify.success(job.message)
      void qc.invalidateQueries({ queryKey: ["lobby-draft", lobbyId] })
      if (job.action === "play") {
        void qc.invalidateQueries({ queryKey: ["match-scores", matchId] })
      }
      onChanged?.()
    },
    onError: (e) => notify.error(e),
  })

  function startDraft() {
    run.mutate({
      action: "start",
      body: {
        mode: "manual",
        ...(poolId ? { mappool_id: Number(poolId) } : {}),
        rules: roundDraftRules(round, edition.data?.settings),
      },
      message: t("dashboard:competitionFlow.rundown.started"),
    })
  }

  /** Referee marks the roll winner (no random roll), then applies forced rollOutcome if any. */
  async function startSide(side: DraftSide) {
    await run.mutateAsync({
      action: "roll",
      body: { red: side === "red" ? 100 : 0, blue: side === "blue" ? 100 : 0 },
      message: t("dashboard:competitionFlow.rundown.sideSet"),
    })
    const forced = forcedRollChoice(facts.rollOutcome)
    if (!forced) return
    await run.mutateAsync({
      action: "choice",
      body: { choice: forced },
      message: t("dashboard:competitionFlow.rundown.choiceSaved"),
    })
  }

  function chooseAfterRoll(choice: RollChoice) {
    run.mutate({
      action: "choice",
      body: { choice },
      message: t("dashboard:competitionFlow.rundown.choiceSaved"),
    })
  }

  function addrefBlock(names: string[]) {
    return names.map((n) => mpCommands.addref(n)).join("\n")
  }

  function pickMap(map: PoolMap) {
    if (!step || (step.type !== "protect" && step.type !== "ban" && step.type !== "pick")) return
    const draftSide = step.side ?? "red"
    run.mutate({
      action: step.type,
      body: { side: draftSide, beatmap_id: String(map.osuBeatmapId), slot: map.slot },
      message: t(`dashboard:competitionFlow.rundown.did.${step.type}`, {
        slot: map.slot,
        team: sideLabel(draftSide),
      }),
    })
  }

  async function wbd(winner: "home" | "away") {
    const winnerName = winner === "home" ? home : away
    const loserName = winner === "home" ? away : home
    const loserSide = winner === "home" ? "away" : "home"
    const ok = await feedback.confirm({
      title: t("dashboard:competitionFlow.node.wbdConfirmTitle", { team: winnerName }),
      description: t("dashboard:competitionFlow.node.wbdConfirm", {
        winner: winnerName,
        loser: loserName,
      }),
      confirmLabel: t("dashboard:competitionFlow.node.wbd", { team: winnerName }),
      destructive: true,
    })
    if (!ok) return
    try {
      await forfeitLobby(lobbyId, { side: loserSide })
      notify.success(t("dashboard:competitionFlow.node.wbdDone", { team: winnerName }))
      void qc.invalidateQueries({ queryKey: ["lobby", lobbyId] })
      void qc.invalidateQueries({ queryKey: ["match", matchId] })
      onChanged?.()
    } catch (error) {
      notify.error(error)
    }
  }

  function inviteBlock(names: string[]) {
    return names.map((n) => mpCommands.invite(n)).join("\n")
  }

  const flowSteps: { id: MatchFlowStep; label: string }[] = [
    { id: "setup", label: t("dashboard:referee.flow.setup") },
    ...(!skipDraft ? [{ id: "draft" as const, label: t("dashboard:referee.flow.draft") }] : []),
    { id: "scores", label: t("dashboard:referee.flow.scores") },
    { id: "finish", label: t("dashboard:referee.flow.finish") },
  ]

  function playWinner(winner: DraftSide) {
    run.mutate({
      action: "play",
      body: { winner },
      message: t("dashboard:competitionFlow.rundown.resultSaved"),
    })
  }

  return (
    <div className="referee-workspace">
      <SheetScoreboard
        t={t}
        streamInput={streamInput}
        facts={facts}
        results={results}
        slotColors={slotColors}
        name={name}
        timerSec={timerSec}
        setCmd={setCmd}
      />

      <div className="referee-workspace__bento referee-workspace__bento--web">
        <div className="referee-workspace__main">
          <RefereeStateRail text={chatPrompt} />

          {!mpIdRaw ? (
            <Text className="referee-sheet__mp-warn">{t("dashboard:referee.missingMpLink")}</Text>
          ) : null}

          <Steps aria-label={t("dashboard:referee.flow.title")}>
            {flowSteps.map((item, index) => (
              <StepButton
                key={item.id}
                index={index}
                label={item.label}
                active={flowStep === item.id}
                done={
                  item.id === "setup"
                    ? Boolean(mpIdRaw)
                    : item.id === "draft"
                      ? draft?.status === "finished" || draft?.status === "playing"
                      : item.id === "scores"
                        ? Boolean(
                            mapScoresQuery.data && asRecordArray(mapScoresQuery.data).length > 0,
                          )
                        : lobbyFinished
                }
                onClick={() => setFlowStep(item.id)}
              />
            ))}
          </Steps>

      {flowStep === "setup" ? (
      <SheetSetupColumn
        t={t}
        isQualifier={isQualifier}
        stageLabel={stageLabel}
        qualifierTeams={qualifierTeams}
        home={home}
        away={away}
        whenLabel={whenLabel}
        mpIdDraft={mpIdDraft}
        setMpIdDraft={setMpIdDraft}
        saveMp={saveMp}
        mpIdRaw={mpIdRaw}
        addTeamId={addTeamId}
        setAddTeamId={setAddTeamId}
        addTeamOptions={addTeamOptions}
        lobbyFinished={lobbyFinished}
        addTeamMut={addTeamMut}
        inviteBlock={inviteBlock}
        removeTeamMut={removeTeamMut}
        redRoster={redRoster}
        homeCaptainId={homeCaptainId}
        redPlayers={redPlayers}
        blueRoster={blueRoster}
        awayCaptainId={awayCaptainId}
        bluePlayers={bluePlayers}
        setupOpen={setupOpen}
        setSetupOpen={setSetupOpen}
        name={name}
        setCmd={setCmd}
        lobbySize={lobbySize}
        facts={facts}
        referees={referees}
        allPlayers={allPlayers}
        streamers={streamers}
        addrefBlock={addrefBlock}
      />
      ) : null}

      {flowStep === "draft" && !skipDraft ? (
        <SheetDraftColumn
          home={home}
          score={score}
          away={away}
          formatLabel={formatLabel}
          t={t}
          step={step}
          sideLabel={sideLabel}
          timerSec={timerSec}
          draft={draft}
          run={run}
          startDraft={startDraft}
          chatPrompt={chatPrompt}
          lastPick={lastPick}
          beatmaps={beatmaps}
          slotOf={slotOf}
          poolId={poolId}
          setPoolOverride={setPoolOverride}
          poolRows={poolRows}
          maps={maps}
          poolLoading={poolLoading}
          lobbyFinished={lobbyFinished}
          facts={facts}
          slotColors={slotColors}
          startSide={startSide}
          chooseAfterRoll={chooseAfterRoll}
          pickMap={pickMap}
          playWinner={playWinner}
          mapWinners={mapWinners}
          lng={lng}
        />
      ) : null}

      {flowStep === "scores" ? (
        <div className="referee-sheet">
          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{t("dashboard:lobby.importScoresTitle")}</Text>
            </Panel.Header>
            <Panel.Body>
              <LobbyImportScores
                lobbyId={lobbyId}
                editionId={editionId}
                matchId={matchId}
                freemodEnabled={Boolean(facts.fmRules)}
                defaultMatchId={mpIdRaw}
                onImported={() => {
                  void qc.invalidateQueries({ queryKey: ["lobby", lobbyId] })
                  void qc.invalidateQueries({ queryKey: ["match-scores", matchId] })
                  onChanged?.()
                }}
              />
            </Panel.Body>
          </Panel>
        </div>
      ) : null}

      {flowStep === "finish" ? (
        <SheetResultPanel
          t={t}
          closeAdvance={closeAdvance}
          lobbyFinished={lobbyFinished}
          showWbd={showWbd}
          homeId={homeId}
          awayId={awayId}
          wbd={wbd}
          home={home}
          away={away}
        />
      ) : null}
        </div>
      </div>
    </div>
  )
}
