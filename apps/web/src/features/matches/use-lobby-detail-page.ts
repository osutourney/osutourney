"use client"

import { rowsOf } from "@/lib/paged-list"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import {
  closeLobby,
  getLobby,
  getLobbyAutoref,
  getMatchCorrections,
  joinLobbyRole,
  leaveLobbyRole,
  listRounds,
  patchLobbyAutoref,
  dispatchReferee,
} from "@/features/competition/api"
import { useLobbyMatch } from "@/features/competition/use-lobby-match"
import { listStaff, listTeams } from "@/lib/dashboard-api"
import { labelOf } from "@/components/resource-list"
import { asRecord } from "@/lib/format-record"
import { useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { useLobbyRoleAccess } from "@/features/competition/lobby-roles"
import { useAuth } from "@/features/auth/auth-provider"
import { lobbyNodeId, type LobbyStaffRole } from "@/features/competition/node-utils"
import { toEntityId } from "@/lib/public-id"
import { lobbyList, readLobbySettings } from "@osutourney/contracts/lobby-settings"

export function useLobbyDetailPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id, lobby_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    lobby_id: string
  }>()
  const lobbyIdNum = toEntityId(lobby_id)
  const router = useRouter()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const { user } = useAuth()
  const access = useLobbyRoleAccess(edition_id)
  const staff = useQuery({
    queryKey: ["staff", edition_id],
    queryFn: () => listStaff({ edition_id }),
    enabled: access.assign,
  })
  const staffRows = rowsOf(staff.data)
  const [playerId, setPlayerId] = useState("")
  const [playerLabel, setPlayerLabel] = useState("")
  const [teamId, setTeamId] = useState("")

  const lobby = useQuery({
    queryKey: ["lobby", lobby_id],
    queryFn: () => getLobby(lobby_id),
  })
  const autoref = useQuery({
    queryKey: ["lobby-autoref", lobby_id],
    queryFn: () => getLobbyAutoref(lobby_id),
  })
  const rounds = useQuery({
    queryKey: ["rounds", edition_id],
    queryFn: () => listRounds(toEntityId(edition_id)),
  })
  const teams = useQuery({
    queryKey: ["teams", edition_id],
    queryFn: () => listTeams({ edition_id }),
  })

  const lobbyRow = (lobby.data ?? {}) as Record<string, unknown>
  const lobbySettings = readLobbySettings(lobby.data?.settings)
  const storedTeamIds = lobbyList(lobby.data?.settings, "team_ids")
  const roundId = String(lobby.data?.round_id ?? "")
  const round =
    rowsOf(rounds.data).find((row) => String(row.id) === roundId) ?? null
  const roundSettings = asRecord(round?.settings) ?? {}
  const assignedTeamIds = useMemo(() => {
    const raw = lobbyList(lobby.data?.settings, "team_ids")
    if (!raw) return new Set<string>()
    return new Set(raw.map((id) => String(id)).filter(Boolean))
  }, [lobby.data?.settings])
  const teamOptions = useMemo(
    () =>
      rowsOf(teams.data)
        .map((team) => ({
          value: String(team.id),
          label: labelOf(team),
          disabled: assignedTeamIds.has(String(team.id)),
        }))
        .filter((opt) => opt.value),
    [teams.data, assignedTeamIds],
  )
  const isQualifierLobby =
    String(roundSettings.format ?? "") === "qualifier" ||
    String(roundSettings.type ?? "").toLowerCase() === "qualifiers" ||
    String(lobbySettings.source ?? "") === "qualifiers_manual" ||
    storedTeamIds != null
  const autorefEnabled =
    autoref.data?.enabled === true || lobbySettings.autorefereeEnabled === true

  const setAutoref = useMutation({
    mutationFn: (enabled: boolean) =>
      patchLobbyAutoref(lobby_id, { enabled, start: enabled }),
    onSuccess: (_data, enabled) => {
      notify.success(
        enabled ? t("dashboard:lobby.autorefEnabled") : t("dashboard:lobby.autorefDisabled"),
      )
      void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
      void qc.invalidateQueries({ queryKey: ["lobby-autoref", lobby_id] })
    },
    onError: (e) => notify.error(e),
  })

  const held = autoref.data?.held === true
  const takeRoom = useMutation({
    mutationFn: (type: "panic" | "resume") => dispatchReferee(lobby_id, type),
    onSuccess: () => {
      notify.success(t("dashboard:lobby.autorefOrderSent"))
      void qc.invalidateQueries({ queryKey: ["lobby-autoref", lobby_id] })
    },
    onError: (e) => notify.error(e),
  })

  const lobbyMatch = useLobbyMatch(lobby_id)
  const matchId = String(lobbyMatch.data?.id ?? "")
  const corrections = useQuery({
    queryKey: ["match-corrections", matchId],
    queryFn: () => getMatchCorrections(matchId) as Promise<Record<string, unknown>>,
    enabled: Boolean(matchId),
  })

  useEffect(() => {
    if (corrections.isError) notify.error(corrections.error)
  }, [corrections.isError, corrections.error, notify])

  const room = useMemo(() => ({ lobby_id: lobbyIdNum }), [lobbyIdNum])
  useRealtimeRoom(room, () => {
    void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
    void qc.invalidateQueries({ queryKey: ["lobby-draft", lobby_id] })
    void qc.invalidateQueries({ queryKey: ["lobby-autoref", lobby_id] })
    void qc.invalidateQueries({ queryKey: ["lobby-match", lobby_id] })
  })

  const finishMatch = useMutation({
    mutationFn: () => closeLobby(lobby_id, true),
    onSuccess: (outcome) => {
      if (outcome.waitingForWinner) notify.error(t("dashboard:lobby.closedWithoutWinner"))
      else notify.success(t("dashboard:lobby.closedAndAdvanced"))
      void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
      void qc.invalidateQueries({ queryKey: ["matches", edition_id] })
      if (matchId) void corrections.refetch()
    },
    onError: (e) => notify.error(e),
  })

  function lobbyRoleLabel(role: LobbyStaffRole) {
    return t(`dashboard:lobby.roleName.${role}`)
  }

  const joinAsMe = useMutation({
    mutationFn: ({ role, joined }: { role: LobbyStaffRole; joined: boolean }) => {
      if (!user?.id) throw new Error(t("dashboard:competitionFlow.loginRequired"))
      return joined
        ? leaveLobbyRole(lobby_id, role, user.id)
        : joinLobbyRole(lobby_id, role, user.id)
    },
    onSuccess: (_data, { role, joined }) => {
      const label = lobbyRoleLabel(role)
      notify.success(
        joined
          ? t("dashboard:lobby.roleCleared", { role: label })
          : t("dashboard:lobby.roleAssigned", { role: label }),
      )
      void qc.invalidateQueries({ queryKey: ["lobby", lobby_id] })
    },
    onError: (e) => notify.error(e),
  })

  const nodeId = lobbyNodeId(lobbyRow)
  const lobbyStatus = String(lobby.data?.status ?? "").toLowerCase()
  const finished =
    lobbyStatus === "closed" ||
    lobbyStatus === "forfeit" ||
    lobbyStatus === "completed" ||
    lobbyStatus === "finished"

  const editionBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`
  const bracketHref = `${editionBase}/bracket`
  const matchesHref = `${editionBase}/matches`

  return {
    t,
    edition_id,
    lobby_id,
    router,
    notify,
    feedback,
    qc,
    user,
    access,
    staffRows,
    playerId,
    setPlayerId,
    playerLabel,
    setPlayerLabel,
    teamId,
    setTeamId,
    lobby,
    autoref,
    lobbyRow,
    lobbySettings,
    teamOptions,
    isQualifierLobby,
    autorefEnabled,
    setAutoref,
    held,
    takeRoom,
    matchId,
    finishMatch,
    lobbyRoleLabel,
    joinAsMe,
    nodeId,
    lobbyStatus,
    finished,
    bracketHref,
    matchesHref,
  }
}

export type LobbyDetailPageModel = ReturnType<typeof useLobbyDetailPage>
