"use client"

import { useMutation, type useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import type { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import type { useAuth } from "@/features/auth/auth-provider"
import { addLobbyTeam, removeLobbyTeam } from "@/features/competition/api"
import { lobbyStaffIds } from "@/features/competition/node-utils"
import { idOf, normalizeOsuName, osuNameOf } from "@/features/competition/referee-sheet/sheet-model"
import type { useSheetMatch } from "@/features/competition/referee-sheet/use-sheet-match"
import type { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecordArray } from "@/lib/format-record"
import { lobbyList } from "@osutourney/contracts/lobby-settings"

/** Staff, rosters and qualifier teams of the lobby on the referee sheet. */
export function useLobbyPeople({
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
}: Pick<ReturnType<typeof useSheetMatch>, "staff" | "players" | "teams" | "facts" | "homeId" | "awayId" | "teamLabel" | "teamName"> & {
  lobby: Record<string, unknown>
  lobbyId: string
  user: ReturnType<typeof useAuth>["user"]
  t: ReturnType<typeof useSiteI18n>["t"]
  notify: ReturnType<typeof useNotify>
  qc: ReturnType<typeof useQueryClient>
  onChanged?: () => void
}) {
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
    const raw = lobbyList(lobby.settings, "team_ids")
    if (!raw) return [] as string[]
    return raw.map((id) => String(id)).filter(Boolean)
  }, [lobby.settings])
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

  return {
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
  }
}
