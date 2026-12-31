"use client"

import { resolveBroadcastTemplates } from "@osutourney/contracts/broadcast-templates"
import {
  availableMapSlots,
  draftChatPrompt,
  formatBanchoLobbyName,
  matchLiveStateText,
  mpCommands,
  mpLinkFor,
  resultsCopypasta,
  type ResultsLabels,
} from "@osutourney/rules/referee-helpers"
import { formatBestOfLabel, timerSecondsForDraftStep } from "@osutourney/rules/referee-rules-facts"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { roundDraftRules, useRoundPool } from "@/features/competition/round-pool"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import {
  draftAction,
  forfeitLobby,
  patchDraftSides,
  patchLobby,
} from "@/features/competition/api"
import {
  forcedRollChoice,
  parseOsuMatchId,
  type DraftEntry,
  type RollChoice,
  type DraftSide,
} from "@/features/competition/node-utils"
import { type PoolMap } from "@/features/competition/pool-maps"
import { useAuth } from "@/features/auth/auth-provider"
import { useEditionTimezone } from "@/hooks/use-edition-timezone"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord } from "@/lib/format-record"
import { toEntityId } from "@/lib/public-id"
import { EditionDateTime } from "@/components/edition-datetime"
import { formatInTimezone } from "@/lib/tournament-timezone"
import {
  broadcastTournamentLabel,
  editionMatchIndex,
} from "@/features/competition/referee-sheet/sheet-model"
import { useLobbyPeople } from "@/features/competition/referee-sheet/use-lobby-people"
import { useSheetMatch } from "@/features/competition/referee-sheet/use-sheet-match"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

export function useRefereeMatchSheet({
  lobby,
  lobbyId,
  matchId,
  editionId,
  round: roundProp = null,
  homeId: homeIdProp,
  awayId: awayIdProp,
  teamLabel: teamLabelProp,
  matchIndex: matchIndexProp,
  finished = false,
  onChanged,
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
  const lobbyClosed = ["closed", "forfeit", "completed"].includes(String(lobby.status ?? ""))
  // Until the referee picks a step, the sheet follows where the match is.
  const [chosenStep, setFlowStep] = useState<MatchFlowStep | null>(null)
  const playStep: MatchFlowStep = skipDraft ? "scores" : "draft"
  const reachedStep: MatchFlowStep =
    lobbyClosed || draft?.status === "finished" ? "finish" : mpIdRaw ? playStep : "setup"
  const flowStep = chosenStep ?? reachedStep
  useEffect(() => setFlowStep(null), [lobbyId])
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

  const {
    referees,
    streamers,
    redRoster,
    blueRoster,
    redPlayers,
    bluePlayers,
    isQualifier,
    qualifierTeams,
    allPlayers,
    homeCaptainId,
    awayCaptainId,
    addTeamId,
    setAddTeamId,
    addTeamOptions,
    addTeamMut,
    removeTeamMut,
  } = useLobbyPeople({
    lobby,
    lobbyId,
    staff,
    players,
    teams,
    facts,
    homeId,
    awayId,
    teamLabel,
    teamName,
    user,
    t,
    notify,
    qc,
    onChanged,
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
  const editionSettingsRec = readStoredEditionSettings(edition.data?.settings)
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
    (lobbyFinished || draft?.status === "finished") && score.red !== score.blue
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
        ? draftChatPrompt({
            kind: "protect",
            team: actingTeam,
            home,
            away,
            homeScore: score.red,
            awayScore: score.blue,
            bestOf: bestOfNum,
          })
        : step?.type === "ban" && actingTeam
          ? draftChatPrompt({
              kind: "ban",
              team: actingTeam,
              home,
              away,
              homeScore: score.red,
              awayScore: score.blue,
              bestOf: bestOfNum,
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

  return {
    t,
    lng,
    qc,
    homeId,
    awayId,
    home,
    away,
    draft,
    step,
    facts,
    slotColors,
    skipDraft,
    mapScoresQuery,
    mapWinners,
    closeAdvance,
    slotOf,
    name,
    whenLabel,
    mpIdRaw,
    mpIdDraft,
    setMpIdDraft,
    setupOpen,
    setSetupOpen,
    flowStep,
    setFlowStep,
    poolId,
    poolRows,
    maps,
    beatmaps,
    poolLoading,
    setPoolOverride,
    referees,
    streamers,
    redRoster,
    blueRoster,
    redPlayers,
    bluePlayers,
    isQualifier,
    qualifierTeams,
    allPlayers,
    homeCaptainId,
    awayCaptainId,
    addTeamId,
    setAddTeamId,
    addTeamOptions,
    addTeamMut,
    removeTeamMut,
    score,
    lobbyFinished,
    stageLabel,
    results,
    lastPick,
    timerSec,
    formatLabel,
    chatPrompt,
    streamInput,
    lobbySize,
    setCmd,
    sideLabel,
    saveMp,
    run,
    startDraft,
    startSide,
    chooseAfterRoll,
    addrefBlock,
    pickMap,
    wbd,
    inviteBlock,
    flowSteps,
    playWinner,
    lobbyClosed,
  }
}
