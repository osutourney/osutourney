"use client"

import {
  announcementText,
  availableMapSlots,
  draftChatPrompt,
  formatBanchoLobbyName,
  formatBestOfLabel,
  matchLiveStateText,
  mpCommands,
  mpLinkFor,
  mpMapBlock,
  mpSetupBlock,
  readMatchMeta,
  refereeRulesFacts,
  resolveBroadcastTemplates,
  resultsCopypasta,
  startingSoonText,
  streamTitle,
  timerSecondsForDraftStep,
  type ResultsLabels,
} from "@osutourney/contracts"
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  CountryFlag,
  Input,
  Panel,
  Stack,
  Text,
  StepButton,
  Steps,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { CopyActionButton } from "@/components/copy-action-button"
import { CopyBlock } from "@/components/copy-block"
import { DraftBoard } from "@/components/draft-board"
import { DraftMappoolStatus } from "@/components/draft-mappool-status"
import { LobbyImportScores } from "@/components/lobby-import-scores"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { RefereeCollapse } from "@/components/referee-collapse"
import { RefereeLobbyControlsCopy } from "@/components/referee-lobby-controls-copy"
import { RefereeRulesStrip } from "@/components/referee-rules-strip"
import { RefereeStateRail } from "@/components/referee-state-rail"
import {
  rowUserAvatar,
  rowUserCountry,
  rowUserDisplayName,
  rowUserRank,
} from "@/components/entity-row-fields"
import { skipDraftForFormat } from "@/features/competition/draft-ui-helpers"
import { roundDraftRules, useRoundPool } from "@/features/competition/round-pool"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import {
  addLobbyTeam,
  closeLobby,
  draftAction,
  forfeitLobby,
  getLobbyDraft,
  getMatch,
  listMatchScores,
  listRounds,
  patchDraftSides,
  patchLobby,
  removeLobbyTeam,
} from "@/features/competition/api"
import {
  activeDraftStep,
  forcedRollChoice,
  lobbyStaffIds,
  parseOsuMatchId,
  readNodeDraft,
  type DraftEntry,
  type RollChoice,
  type DraftSide,
} from "@/features/competition/node-utils"
import { type PoolMap } from "@/features/competition/pool-maps"
import { useAuth } from "@/features/auth/auth-provider"
import { getEdition, getTournament, listPlayers, listStaff, listTeams } from "@/features/dashboard/api"
import { useEditionTimezone } from "@/features/dashboard/use-edition-timezone"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { asRecord, asRecordArray } from "@/lib/format-record"
import { toEntityId } from "@/lib/public-id"
import { EditionDateTime } from "@/components/edition-datetime"
import { formatInTimezone } from "@/lib/tournament-timezone"

/**
 * Bancho `!mp addref` / `!mp invite` need the osu! username — never Discord /
 * platform `username`. Missing osu link → empty (no Discord fallback).
 */
function osuNameOf(row: Record<string, unknown>): string {
  const user = asRecord(row.user) ?? {}
  const profile = asRecord(row.profile) ?? asRecord(user.profile) ?? {}
  const osuIdentity = asRecord(profile.osuIdentity) ?? asRecord(profile.osu_identity) ?? {}
  return String(
    row.osuUsername ??
      row.osu_username ??
      user.osuUsername ??
      user.osu_username ??
      osuIdentity.username ??
      "",
  ).trim()
}

/** Bancho usernames: spaces → `_`, compare case-insensitively. */
function normalizeOsuName(name: string): string {
  return name.trim().replace(/\s+/g, "_").toLowerCase()
}

/** `Tournament | Edition` when both differ; otherwise whichever is present. */
function broadcastTournamentLabel(tournamentName: string, editionName: string): string {
  const tournament = tournamentName.trim()
  const edition = editionName.trim()
  if (tournament && edition && tournament.toLowerCase() !== edition.toLowerCase()) {
    return `${tournament} | ${edition}`
  }
  return tournament || edition
}

function idOf(row: Record<string, unknown>): string {
  return String(row.id ?? row.user_id ?? row.userId ?? "")
}

/**
 * Unified referee surface: collapsible Bancho setup, Next Action + draft board,
 * colored mappool. Shared by lobby Sheet and bracket node Rundown.
 */
function editionMatchIndex(
  preferred: number | null | undefined,
  matchRow: Record<string, unknown>,
  lobbyRow: Record<string, unknown>,
): number | undefined {
  const settings = asRecord(lobbyRow.settings) ?? {}
  const result = asRecord(matchRow.result) ?? {}
  const candidates = [
    preferred,
    matchRow.match_index,
    matchRow.matchIndex,
    result.match_index,
    result.matchIndex,
    settings.match_index,
    settings.matchIndex,
  ]
  for (const value of candidates) {
    if (typeof value === "number" && Number.isFinite(value)) return value
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return undefined
}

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

  const match = useQuery({
    queryKey: ["match", matchId],
    queryFn: () => getMatch(matchId),
    enabled: Boolean(matchId),
  })
  const teams = useQuery({
    queryKey: ["teams", editionId],
    queryFn: () => listTeams({ edition_id: editionId }),
  })
  const players = useQuery({
    queryKey: ["players", editionId],
    queryFn: () => listPlayers({ edition_id: editionId }),
  })
  const staff = useQuery({
    queryKey: ["staff", editionId],
    queryFn: () => listStaff({ edition_id: editionId }),
  })
  const rounds = useQuery({
    queryKey: ["rounds", editionId],
    queryFn: () => listRounds(editionIdNum),
  })
  const draftQuery = useQuery({
    queryKey: ["lobby-draft", lobbyId],
    queryFn: () => getLobbyDraft(lobbyId),
    enabled: Boolean(lobbyId),
  })
  const edition = useQuery({
    queryKey: ["dash-edition", editionId],
    queryFn: () => getEdition(editionId),
  })
  const tournamentId = String(edition.data?.tournament_id ?? edition.data?.tournamentId ?? "")
  const tournament = useQuery({
    queryKey: ["dash-tournament", tournamentId],
    queryFn: () => getTournament(tournamentId),
    enabled: Boolean(tournamentId),
    staleTime: 60_000,
  })

  const teamName = useMemo(
    () => new Map(asRecordArray(teams.data).map((team) => [String(team.id), labelOf(team)])),
    [teams.data],
  )
  const teamSeed = useMemo(() => {
    const map = new Map<string, number>()
    for (const team of asRecordArray(teams.data)) {
      const seed = Number(team.seed)
      if (Number.isFinite(seed) && seed > 0) map.set(String(team.id), Math.floor(seed))
    }
    return map
  }, [teams.data])
  const row = match.data ?? {}
  const homeId = homeIdProp ?? String(row.home_team_id ?? "")
  const awayId = awayIdProp ?? String(row.away_team_id ?? "")
  const teamLabel =
    teamLabelProp ?? ((id: string) => teamName.get(id) ?? id)
  const home = homeId ? teamLabel(homeId) : t("dashboard:competitionFlow.sideRed")
  const away = awayId ? teamLabel(awayId) : t("dashboard:competitionFlow.sideBlue")
  const homeSeed = homeId ? teamSeed.get(homeId) ?? null : null
  const awaySeed = awayId ? teamSeed.get(awayId) ?? null : null
  const draft = readNodeDraft(draftQuery.data)
  const step = activeDraftStep(draft)
  const meta = readMatchMeta(row.result)
  const settings = useMemo(() => asRecord(lobby.settings) ?? {}, [lobby.settings])
  const roundId = String(row.round_id ?? row.roundId ?? lobby.round_id ?? lobby.roundId ?? "")
  const round =
    roundProp ??
    asRecordArray(rounds.data).find((r) => String(r.id) === roundId) ??
    null
  const facts = useMemo(
    () =>
      refereeRulesFacts({
        draft,
        lobbySettings: settings,
        roundSettings: round?.settings,
        editionSettings: edition.data?.settings,
      }),
    [draft, settings, round?.settings, edition.data?.settings],
  )
  const slotColors = useMemo(
    () => resolveSlotColors(readEditionSettings(edition.data?.settings)),
    [edition.data?.settings],
  )
  const skipDraft = skipDraftForFormat(facts.format)
  const playersPerSide = facts.playersPerSide ?? Number(settings.players_per_side ?? 1)
  const mapScoresQuery = useQuery({
    queryKey: ["match-scores", matchId],
    queryFn: () => listMatchScores(matchId),
    enabled: Boolean(matchId),
  })
  const mapWinners = useMemo(() => {
    const out = new Map<number, DraftSide>()
    for (const row of asRecordArray(mapScoresQuery.data)) {
      const bmId = Number(row.beatmap_id ?? row.beatmapId ?? 0)
      const winnerTeam = String(row.winner_team_id ?? row.winnerTeamId ?? "")
      if (!bmId || !winnerTeam) continue
      if (winnerTeam === homeId) out.set(bmId, "red")
      if (winnerTeam === awayId) out.set(bmId, "blue")
    }
    return out
  }, [mapScoresQuery.data, homeId, awayId])
  const closeAdvance = useMutation({
    mutationFn: () => closeLobby(lobbyId, true),
    onSuccess: () => {
      notify.success(t("dashboard:lobby.closedAndAdvanced"))
      void qc.invalidateQueries({ queryKey: ["lobby", lobbyId] })
      onChanged?.()
    },
    onError: (e) => notify.error(e),
  })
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
    teamMode: 2,
    scoreMode: 3,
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

  const mapStep =
    step && step.type !== "play" && step.type !== "tiebreaker" ? step : undefined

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
      <div className="referee-workspace__span">
        <div className="referee-sheet__broadcast">
          <div className="referee-sheet__broadcast-text">
            <Text style={{ fontWeight: 600 }}>{t("dashboard:referee.broadcastTitle")}</Text>
            <Text muted>{t("dashboard:referee.broadcastHint")}</Text>
          </div>
          <Toolbar className="referee-sheet__broadcast-actions">
            <CopyActionButton
              text={streamTitle(streamInput)}
              label={t("dashboard:referee.streamTitle")}
              title={t("dashboard:referee.streamTitle")}
            />
            <CopyActionButton
              text={announcementText(streamInput)}
              label={t("dashboard:referee.announcement")}
              title={t("dashboard:referee.announcement")}
            />
            <CopyActionButton
              text={startingSoonText(streamInput)}
              label={t("dashboard:referee.startingSoon")}
              title={t("dashboard:referee.startingSoon")}
            />
            {facts.format !== "qualifier" ? (
              <CopyActionButton
                text={results}
                label={t("dashboard:referee.resultsTitle")}
                title={t("dashboard:referee.resultsTitle")}
              />
            ) : null}
          </Toolbar>
        </div>

        <RefereeRulesStrip facts={facts} slotColors={slotColors} />

        <RefereeLobbyControlsCopy
          lobbyName={name}
          preferredTimerSec={timerSec}
          setRulesCommand={setCmd}
        />
      </div>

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
      <div className="referee-sheet referee-sheet--setup">
        <div className="referee-sheet__col">
          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{t("dashboard:referee.detailsTitle")}</Text>
            </Panel.Header>
            <Panel.Body>
              <Stack spacing="tight">
                <Text>
                  {isQualifier
                    ? `${stageLabel || t("dashboard:lobby.teamsTitle")} · ${qualifierTeams.length}`
                    : `${home} vs ${away}`}
                </Text>
                {whenLabel ? <Text muted>{whenLabel}</Text> : null}
                <FormField
                  label={t("dashboard:referee.mpLink")}
                  description={t("dashboard:referee.mpLinkHint")}
                >
                  <div className="referee-sheet__mp-row">
                    <Input
                      value={mpIdDraft}
                      onChange={(e) => setMpIdDraft(e.target.value)}
                      placeholder="https://osu.ppy.sh/community/matches/…"
                    />
                    <Button size="sm" loading={saveMp.isPending} onClick={() => saveMp.mutate()}>
                      {t("dashboard:common.save")}
                    </Button>
                  </div>
                </FormField>
                {mpIdRaw ? (
                  <CopyActionButton
                    text={mpLinkFor(mpIdRaw)}
                    label={t("dashboard:referee.mpLink")}
                    title={t("dashboard:referee.mpLink")}
                  />
                ) : null}
              </Stack>
            </Panel.Body>
          </Panel>

          <Panel>
            <Panel.Header>
              <Toolbar>
                <Text style={{ fontWeight: 600 }}>
                  {isQualifier
                    ? t("dashboard:lobby.teamsTitle")
                    : t("dashboard:matches.participants")}
                </Text>
              </Toolbar>
            </Panel.Header>
            <Panel.Body>
              {isQualifier ? (
                <Stack spacing="tight">
                  <Text muted>{t("dashboard:lobby.qualifierTeamsHint")}</Text>
                  <Toolbar className="referee-sheet__add-team">
                    <EntitySelect
                      size="sm"
                      value={addTeamId || null}
                      onValueChange={(next) => setAddTeamId(next ?? "")}
                      options={addTeamOptions}
                      placeholder={t("dashboard:lobby.addTeamPlaceholder")}
                      disabled={lobbyFinished || addTeamMut.isPending}
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!addTeamId || lobbyFinished}
                      loading={addTeamMut.isPending}
                      onClick={() => addTeamMut.mutate(addTeamId)}
                    >
                      {t("dashboard:lobby.addTeam")}
                    </Button>
                  </Toolbar>
                  {qualifierTeams.length === 0 ? (
                    <Text muted>{t("dashboard:lobby.noTeams")}</Text>
                  ) : (
                    <div className="referee-sheet__participants-body referee-sheet__participants-body--multi">
                      {qualifierTeams.map((team) => (
                        <ParticipantSide
                          key={team.id}
                          teamLabel={team.label}
                          sideLabel={
                            team.rows.length
                              ? String(team.rows.length)
                              : ""
                          }
                          rows={team.rows}
                          captainUserId={team.captainUserId}
                          inviteTeamText={
                            team.rows.map(osuNameOf).filter(Boolean).length
                              ? inviteBlock(team.rows.map(osuNameOf).filter(Boolean))
                              : ""
                          }
                          onRemove={
                            lobbyFinished
                              ? undefined
                              : () => removeTeamMut.mutate(team.id)
                          }
                          removing={removeTeamMut.isPending && removeTeamMut.variables === team.id}
                        />
                      ))}
                    </div>
                  )}
                </Stack>
              ) : (
                <div className="referee-sheet__participants-body">
                  <ParticipantSide
                    teamLabel={home}
                    sideLabel={t("dashboard:competitionFlow.sideRed")}
                    rows={redRoster}
                    captainUserId={homeCaptainId}
                    inviteTeamText={redPlayers.length ? inviteBlock(redPlayers) : ""}
                  />
                  <ParticipantSide
                    teamLabel={away}
                    sideLabel={t("dashboard:competitionFlow.sideBlue")}
                    rows={blueRoster}
                    captainUserId={awayCaptainId}
                    inviteTeamText={bluePlayers.length ? inviteBlock(bluePlayers) : ""}
                  />
                </div>
              )}
            </Panel.Body>
          </Panel>
        </div>

        <div className="referee-sheet__col">
          <RefereeCollapse
            title={t("dashboard:referee.setupTitle")}
            hint={t("dashboard:referee.setupHint")}
            open={setupOpen}
            onOpenChange={setSetupOpen}
          >
            <div className="referee-sheet__prep-grid">
              <CopyBlock
                editable
                title={t("dashboard:referee.setupMake")}
                hint={t("dashboard:referee.setupMakeHint")}
                text={mpCommands.make(name)}
              />
              <CopyBlock
                editable
                title={t("dashboard:referee.setupSet")}
                hint={t("dashboard:referee.setupSetHint")}
                text={setCmd}
              />
              <CopyBlock
                editable
                title={t("dashboard:referee.setupFull")}
                hint={t("dashboard:referee.setupHint")}
                text={mpSetupBlock({
                  lobbyName: name,
                  settings: { size: lobbySize, teamMode: 2, scoreMode: 3 },
                  referees,
                  players: allPlayers,
                })}
              />
              {streamers.length ? (
                <CopyBlock
                  editable
                  title={t("dashboard:referee.inviteStreamer")}
                  hint={t("dashboard:referee.addrefStreamerHint")}
                  text={addrefBlock(streamers)}
                />
              ) : (
                <CopyBlock
                  editable
                  title={t("dashboard:referee.inviteStreamer")}
                  hint={t("dashboard:referee.inviteStreamerEmpty")}
                  text={mpCommands.addref("streamer")}
                />
              )}
            </div>
          </RefereeCollapse>
        </div>
      </div>
      ) : null}

      {flowStep === "draft" && !skipDraft ? (
        <div className="referee-sheet referee-sheet--draft">
        <div className="referee-sheet__col">
          <Panel>
            <Panel.Header>
              <Toolbar>
                <Text style={{ fontWeight: 700 }}>
                  {home} {score.red} – {score.blue} {away}
                </Text>
                <Text muted>{formatLabel}</Text>
              </Toolbar>
            </Panel.Header>
            <Panel.Body>
              <Stack spacing="tight">
                <div className="referee-next-action">
                  <Text className="referee-next-action__title">
                    {t("dashboard:referee.nextAction")}
                  </Text>
                  {step ? (
                    <Text>
                      {t("dashboard:referee.helperStep", {
                        step: t(`dashboard:competitionFlow.rundown.step.${step.type}`),
                        team: sideLabel(step.side),
                      })}
                    </Text>
                  ) : (
                    <Text muted>{t("dashboard:competitionFlow.rundown.notStarted")}</Text>
                  )}
                  <Text className="referee-next-action__timer">
                    {t("dashboard:referee.stepTimer", { seconds: timerSec })}
                  </Text>
                  <Toolbar>
                    {!draft ? (
                      <Button size="sm" loading={run.isPending} onClick={startDraft}>
                        {t("dashboard:competitionFlow.rundown.start")}
                      </Button>
                    ) : null}
                    {mapStep ? (
                      <Text muted>
                        {t("dashboard:competitionFlow.rundown.mapPrompt", {
                          action: t(`dashboard:competitionFlow.rundown.step.${mapStep.type}`),
                          team: sideLabel(mapStep.side),
                        })}
                      </Text>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void navigator.clipboard.writeText(chatPrompt)}
                    >
                      {t("dashboard:referee.copyState")}
                    </Button>
                    {draft && !lobbyFinished ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={run.isPending}
                        onClick={() =>
                          run.mutate({
                            action: "undo",
                            message: t("dashboard:competitionFlow.rundown.undone"),
                          })
                        }
                      >
                        {t("dashboard:competitionFlow.rundown.undo")}
                      </Button>
                    ) : null}
                  </Toolbar>
                  {lastPick?.beatmap_id ? (
                    <CopyActionButton
                      text={mpMapBlock({
                        beatmapId: lastPick.beatmap_id,
                        slot: lastPick.slot,
                        timerSeconds: timerSec,
                      })}
                      label={t("dashboard:referee.actionLoad")}
                      title={t("dashboard:referee.nextMap", { slot: slotOf(lastPick) })}
                      variant="default"
                    />
                  ) : null}
                </div>

                <div className="referee-overview-lists">
                  <Text muted>
                    {t("dashboard:referee.overviewFirst", {
                      protect: draft?.protects[0] ? slotOf(draft.protects[0]) : "—",
                      ban: draft?.bans[0] ? slotOf(draft.bans[0]) : "—",
                      pick: draft?.picks[0] ? slotOf(draft.picks[0]) : "—",
                    })}
                  </Text>
                  <OverviewLine
                    label={t("dashboard:referee.results.protects")}
                    items={(draft?.protects ?? []).map((e) => `${side(e)} ${slotOf(e)}`)}
                  />
                  <OverviewLine
                    label={t("dashboard:referee.results.bans")}
                    items={(draft?.bans ?? []).map((e) => `${side(e)} ${slotOf(e)}`)}
                  />
                  <OverviewLine
                    label={t("dashboard:referee.results.rundown")}
                    items={(draft?.picks ?? []).map((e) => `${slotOf(e)} · ${side(e)}`)}
                  />
                </div>

                {!draft ? (
                  <Stack spacing="tight">
                    <EntitySelect
                      value={poolId || null}
                      onValueChange={(next) => setPoolOverride(next ?? "")}
                      placeholder={t("dashboard:competitionFlow.rundown.pickPool")}
                      options={poolRows.map((r) => ({ value: String(r.id), label: labelOf(r) }))}
                    />
                    {!poolId ? (
                      <Text muted>{t("dashboard:competitionFlow.rundown.noPool")}</Text>
                    ) : null}
                  </Stack>
                ) : (
                  <DraftBoard
                    draft={draft}
                    maps={maps}
                    poolId={poolId}
                    poolLoading={poolLoading}
                    poolRows={poolRows}
                    onPoolChange={setPoolOverride}
                    redLabel={home}
                    blueLabel={away}
                    busy={run.isPending}
                    locked={lobbyFinished}
                    rollOutcome={facts.rollOutcome}
                    onStartSide={(side) => void startSide(side)}
                    onChoice={chooseAfterRoll}
                    onUndo={() =>
                      run.mutate({
                        action: "undo",
                        message: t("dashboard:competitionFlow.rundown.undone"),
                      })
                    }
                    onPick={pickMap}
                    onPlayWinner={playWinner}
                    mapWinners={mapWinners}
                  />
                )}
              </Stack>
            </Panel.Body>
          </Panel>
        </div>

        <div className="referee-sheet__col">
          <DraftMappoolStatus
            beatmaps={beatmaps}
            draft={draft}
            slotColors={slotColors}
            poolLoading={poolLoading}
            timerSec={timerSec}
            redLabel={home}
            blueLabel={away}
            lng={lng}
          />
        </div>
      </div>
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
        <div className="referee-sheet">
          <Panel>
            <Panel.Header>
              <Text style={{ fontWeight: 600 }}>{t("dashboard:referee.flow.finish")}</Text>
            </Panel.Header>
            <Panel.Body>
              <Stack spacing="tight">
                <Toolbar>
                  <Button
                    size="sm"
                    variant="default"
                    loading={closeAdvance.isPending}
                    disabled={lobbyFinished}
                    onClick={() => closeAdvance.mutate()}
                  >
                    {t("dashboard:lobby.closeAndAdvance")}
                  </Button>
                </Toolbar>
                {showWbd ? (
                  <Stack spacing="tight">
                    <Text style={{ fontWeight: 600 }}>
                      {t("dashboard:competitionFlow.node.wbdTitle")}
                    </Text>
                    <Toolbar>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={lobbyFinished || !homeId || !awayId}
                        onClick={() => void wbd("home")}
                      >
                        {t("dashboard:competitionFlow.node.wbd", { team: home })}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={lobbyFinished || !homeId || !awayId}
                        onClick={() => void wbd("away")}
                      >
                        {t("dashboard:competitionFlow.node.wbd", { team: away })}
                      </Button>
                    </Toolbar>
                  </Stack>
                ) : null}
              </Stack>
            </Panel.Body>
          </Panel>
        </div>
      ) : null}
        </div>
      </div>
    </div>
  )
}

function OverviewLine({ label, items }: { label: string; items: string[] }) {
  return (
    <div className="referee-overview-lists__row">
      <Text muted>{label}:</Text>
      <Text>{items.length ? items.join(" · ") : "—"}</Text>
    </div>
  )
}

function ParticipantSide({
  teamLabel,
  sideLabel,
  rows,
  captainUserId,
  inviteTeamText,
  onRemove,
  removing = false,
}: {
  teamLabel: string
  sideLabel: string
  rows: Record<string, unknown>[]
  captainUserId: string
  inviteTeamText: string
  onRemove?: () => void
  removing?: boolean
}) {
  const { t } = useSiteI18n()
  return (
    <div className="referee-participants">
      <div className="referee-participants__head">
        <Text style={{ fontWeight: 600 }}>
          {teamLabel}
          {sideLabel ? (
            <span className="referee-participants__side"> · {sideLabel}</span>
          ) : null}
        </Text>
        <Toolbar className="referee-participants__actions">
          {inviteTeamText ? (
            <CopyActionButton
              text={inviteTeamText}
              label={t("dashboard:referee.inviteTeam")}
              title={t("dashboard:referee.inviteTeam")}
            />
          ) : null}
          {onRemove ? (
            <Button
              size="sm"
              variant="ghost"
              loading={removing}
              onClick={onRemove}
            >
              {t("dashboard:lobby.removeTeam")}
            </Button>
          ) : null}
        </Toolbar>
      </div>
      {rows.length === 0 ? (
        <Text muted>—</Text>
      ) : (
        <ul className="referee-participants__list">
          {rows.map((row) => {
            const name = osuNameOf(row) || rowUserDisplayName(row)
            const avatar = rowUserAvatar(row)
            const country = rowUserCountry(row)
            const rank = rowUserRank(row)
            const userId = String(row.user_id ?? row.userId ?? "")
            const isCaptain = Boolean(captainUserId) && userId === captainUserId
            const inviteName = osuNameOf(row)
            return (
              <li key={String(row.id ?? (userId || name))} className="referee-participants__row">
                <div className="referee-participants__main">
                  <div className="referee-participants__left">
                    <div className="referee-participants__identity">
                      <Avatar className="referee-participants__avatar">
                        {avatar ? <AvatarImage src={avatar} alt="" /> : null}
                        <AvatarFallback>{name.slice(0, 2).toUpperCase() || "?"}</AvatarFallback>
                      </Avatar>
                      <div className="referee-participants__meta">
                        <div className="referee-participants__name-row">
                          {country ? <CountryFlag code={country} name={country} /> : null}
                          <span className="referee-participants__name">{name || "—"}</span>
                        </div>
                        {rank ? (
                          <Text muted className="referee-participants__rank">
                            #{rank}
                          </Text>
                        ) : null}
                      </div>
                    </div>
                    {inviteName ? (
                      <div className="referee-participants__row-actions">
                        <CopyActionButton
                          text={mpCommands.invite(inviteName)}
                          label={t("dashboard:referee.invite")}
                          title={t("dashboard:referee.invitePlayer", { name: inviteName })}
                          size="sm"
                        />
                      </div>
                    ) : null}
                  </div>
                  {isCaptain ? (
                    <div className="referee-participants__status">
                      <Badge variant="outline" className="status-chip__info">
                        {t("dashboard:referee.captain")}
                      </Badge>
                    </div>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
