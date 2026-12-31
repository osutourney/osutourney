"use client"

import { matchStreamingExportUrl } from "@/features/competition/api"
import { useEditionAccess } from "@/hooks/use-edition-access"
import { useRoleDesk } from "@/hooks/use-role-desk"
import type { PlayerListItemView, TeamListItemView } from "@osutourney/contracts/entity-views"
import type { RoundView, LobbyView, MatchListItemView } from "@osutourney/contracts/competition-views"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams, useSearchParams } from "next/navigation"
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import {
  rowUserAvatar,
  rowUserCountry,
  rowUserDiscordId,
  rowUserDisplayName,
} from "@/components/entity-row-fields"
import { asPagedList, withPageParams, rowsOf } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { type RowAction } from "@/components/list-row"
import { labelOf } from "@/components/resource-list"
import { statusText } from "@/components/status-chip"
import {
  forfeitLobby,
  listLobbies,
  listMatches,
  listRounds,
} from "@/features/competition/api"
import { lobbyNodeId } from "@/features/competition/node-utils"
import { useAuth } from "@/features/auth/auth-provider"
import { useEditionTimezone } from "@/hooks/use-edition-timezone"
import { useEditionModules } from "@/hooks/use-edition-modules"
import {
  getEdition,
  listPlayers,
  listStaff,
  listTeams,
} from "@/lib/dashboard-api"
import { listEditionDivisions } from "@/lib/divisions-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  groupPlayersByTeam,
  playerAvatar,
  playerCountry,
  sortRoster,
  teamLogo,
} from "@/features/site/portal-data"
import { matchesAnyPrefix, useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { groupByDate } from "@/lib/group-by-date"
import { UNASSIGNED } from "@/lib/list-filters"
import { toEntityId } from "@/lib/public-id"
import { isQualifierRound } from "@/lib/round-kind"
import { useUrlFilters } from "@/lib/use-url-filters"
import { type Row, idOf, scheduledOf } from "@/features/matches/match-rows"
import { FILTER_KEYS, streamUrlOf } from "@/features/matches/matches-model"
import { readLobbySettings } from "@osutourney/contracts/lobby-settings"

export function useMatchesPage() {
  const { t, lng } = useSiteI18n()
  const { user } = useAuth()
  const notify = useNotify()
  const feedback = useFeedback()
  const { tournament_id, edition_id } = useParams<{
    tournament_id: string
    edition_id: string
  }>()
  const editionIdNum = toEntityId(edition_id)
  const qc = useQueryClient()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const searchParams = useSearchParams()
  const [lobbyOpen, setLobbyOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)
  const [qualifierRoundId, setQualifierRoundId] = useState("")
  const [metaMatch, setMetaMatch] = useState<Row | null>(null)
  // A referee's desk opens on their own queue; the switch still shows everything.
  const { access } = useEditionAccess(edition_id)
  const { desk } = useRoleDesk(access)
  const [mineOnly, setAssignedToMe] = useState<boolean | null>(null)
  const assignedToMe = mineOnly ?? desk === "referee"
  // The broadcast desk is a day agenda: what is over stays out until asked for.
  const [agendaOnly, setUpcomingOnly] = useState<boolean | null>(null)
  const upcomingOnly = agendaOnly ?? desk === "broadcast"

  useEffect(() => {
    if (searchParams.get("generateQuals") === "1") setGenerateOpen(true)
  }, [searchParams])
  const timezone = useEditionTimezone(edition_id)
  const { modules } = useEditionModules(edition_id, tournament_id)
  const multiDivision = modules.multiDivision !== false

  const editionBase = `/${lng}/dashboard/${tournament_id}/${edition_id}`
  const lobbyBase = `${editionBase}/matches/lobbies`

  const rounds = useQuery({
    queryKey: ["rounds", edition_id],
    queryFn: () => listRounds(editionIdNum),
  })
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
  })
  const edition = useQuery({
    queryKey: ["dash-edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })
  const staff = useQuery({
    queryKey: ["staff", edition_id],
    queryFn: () => listStaff({ edition_id }),
  })

  const staffByUserId = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string
        avatarUrl: string | null
        osuId: string | null
        osuUsername: string | null
        osuAvatarUrl: string | null
        discordId: string | null
        discordUsername: string | null
        discordAvatarUrl: string | null
        roles: string[]
        permissions: string[]
      }
    >()
    for (const row of rowsOf(staff.data)) {
      const uid = String(row.user_id)
      if (!uid) continue
      map.set(uid, {
        name: rowUserDisplayName(row),
        avatarUrl: rowUserAvatar(row),
        osuId: row.osuId,
        osuUsername: row.osuUsername,
        osuAvatarUrl: row.osuAvatarUrl,
        discordId: rowUserDiscordId(row),
        discordUsername: row.discordUsername,
        discordAvatarUrl: row.discordAvatarUrl,
        roles: row.active ? row.roles.map(String) : [],
        permissions: row.active ? row.permissions.map(String) : [],
      })
    }
    return map
  }, [staff.data])

  const room = useMemo(() => ({ edition_id: editionIdNum }), [editionIdNum])
  useRealtimeRoom(room, (event) => {
    if (!matchesAnyPrefix(event, ["lobby", "match", "round", "competition"])) return
    void qc.invalidateQueries({ queryKey: ["matches", edition_id] })
    void qc.invalidateQueries({ queryKey: ["lobbies", edition_id] })
  })

  const roundRows = useMemo(() => asPagedList<RoundView>(rounds.data, paging.limit).items, [rounds.data, paging.limit])
  const divisionRows = useMemo(() => divisions.data ?? [], [divisions.data])
  const showDivision = multiDivision && divisionRows.length > 1
  const roundName = useMemo(
    () => new Map(roundRows.map((round) => [String(round.id), labelOf(round)])),
    [roundRows],
  )
  const roundSettings = useMemo(
    () => new Map(roundRows.map((round) => [String(round.id), round.settings])),
    [roundRows],
  )
  const qualifierRounds = useMemo(() => roundRows.filter(isQualifierRound), [roundRows])
  const activeQualifierId =
    qualifierRoundId || (qualifierRounds[0] ? String(qualifierRounds[0].id) : "")

  const qualifierRoundIds = useMemo(
    () => new Set(qualifierRounds.map((round) => String(round.id))),
    [qualifierRounds],
  )
  const myUserId = user?.id ? String(user.id) : ""
  const matches = useQuery({
    queryKey: ["matches", edition_id, paging.page, paging.limit, filters.values, [...qualifierRoundIds].join(","), assignedToMe, upcomingOnly],
    enabled: rounds.isSuccess,
    queryFn: () =>
      listMatches(
        editionIdNum,
        withPageParams(
          {
            q: filters.values.q,
            division: filters.values.division,
            round: filters.values.round,
            status: filters.values.status,
            excludeRounds: [...qualifierRoundIds].join(","),
            staff: assignedToMe ? myUserId : "",
            upcoming: upcomingOnly ? "1" : "",
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const matchPage = useMemo(() => asPagedList<MatchListItemView>(matches.data, paging.limit), [matches.data, paging.limit])
  const matchIds = matchPage.items.map((row) => String(row.id ?? "")).filter(Boolean).join(",")
  const pageTeamIds = useMemo(() => {
    const ids = new Set<string>()
    for (const row of matchPage.items) {
      const home = idOf(row, "home_team_id")
      const away = idOf(row, "away_team_id")
      if (home) ids.add(home)
      if (away) ids.add(away)
    }
    return [...ids].join(",")
  }, [matchPage.items])
  const lobbies = useQuery({
    queryKey: ["lobbies", edition_id, matchIds],
    enabled: matches.isSuccess && matchIds.length > 0,
    queryFn: () => listLobbies(editionIdNum, { match_ids: matchIds }),
  })
  const teams = useQuery({
    queryKey: ["teams", edition_id, pageTeamIds],
    enabled: matches.isSuccess && pageTeamIds.length > 0,
    queryFn: () => listTeams({ edition_id, ids: pageTeamIds }),
  })
  const players = useQuery({
    queryKey: ["match-side-players", edition_id],
    enabled: matches.isSuccess && pageTeamIds.length > 0,
    queryFn: () => listPlayers({ edition_id, limit: "500" }),
  })
  const teamRows = useMemo(() => asPagedList<TeamListItemView>(teams.data, paging.limit).items, [teams.data, paging.limit])
  const teamById = useMemo(
    () => new Map(teamRows.map((team) => [String(team.id), team])),
    [teamRows],
  )
  const teamName = useMemo(
    () => new Map(teamRows.map((team) => [String(team.id), labelOf(team)])),
    [teamRows],
  )
  const playersByTeam = useMemo(() => {
    const grouped = groupPlayersByTeam(asPagedList<PlayerListItemView>(players.data, 500).items)
    const sorted = new Map<string, Row[]>()
    for (const [teamId, roster] of grouped) {
      sorted.set(teamId, sortRoster(roster))
    }
    return sorted
  }, [players.data])

  function sideMark(team: Row | undefined): { logo: string | null; country: string | null } {
    if (!team) return { logo: null, country: null }
    const roster = playersByTeam.get(String(team.id)) ?? []
    const lead = roster[0]
    return {
      logo: teamLogo(team) ?? (lead ? playerAvatar(lead) : null),
      country: rowUserCountry(team) ?? (lead ? playerCountry(lead) : null),
    }
  }
  const lobbyRows = useMemo(() => asPagedList<LobbyView>(lobbies.data, paging.limit).items, [lobbies.data, paging.limit])
  const lobbyById = useMemo(
    () => new Map(lobbyRows.map((lobby) => [String(lobby.id), lobby])),
    [lobbyRows],
  )
  const lobbyByMatchId = useMemo(() => {
    const map = new Map<string, Row>()
    for (const lobby of lobbyRows) {
      const mid = idOf(lobby, "match_id", "matchId")
      if (mid) map.set(mid, lobby)
    }
    return map
  }, [lobbyRows])

  const lobbyForMatch = useCallback(
    (match: Row): Row | undefined => {
      const byId = lobbyById.get(idOf(match, "lobby_id") ?? "")
      if (byId) return byId
      return lobbyByMatchId.get(String(match.id ?? ""))
    },
    [lobbyById, lobbyByMatchId],
  )
  const qualifierLobbiesQuery = useQuery({
    queryKey: ["qualifier-lobbies", edition_id, activeQualifierId, paging.page, paging.limit],
    enabled: Boolean(activeQualifierId),
    queryFn: () =>
      listLobbies(
        editionIdNum,
        withPageParams({ round: activeQualifierId }, paging.page, paging.limit),
      ),
  })
  const qualifierPage = useMemo(
    () => asPagedList<LobbyView>(qualifierLobbiesQuery.data, paging.limit),
    [qualifierLobbiesQuery.data, paging.limit],
  )
  /** Bracket / head-to-head matches only — qualifier lobbies live on the Qualifiers tab. */
  const allMatches = matchPage.items

  const groups = useMemo(
    () =>
      groupByDate(
        [...allMatches].sort((a, b) =>
          String(scheduledOf(a) ?? "").localeCompare(String(scheduledOf(b) ?? "")),
        ),
        scheduledOf,
      ),
    [allMatches],
  )

  const qualifierLobbies = useMemo(
    () => qualifierPage.items.filter((lobby) => !lobbyNodeId(lobby)),
    [qualifierPage.items],
  )

  async function forfeitSide(match: Row, side: "home" | "away") {
    const lobby = lobbyForMatch(match)
    if (!lobby) {
      notify.error(t("dashboard:matches.forfeitNoLobby"))
      return
    }
    const home = teamName.get(idOf(match, "home_team_id") ?? "") ?? t("dashboard:competitionFlow.sideRed")
    const away = teamName.get(idOf(match, "away_team_id") ?? "") ?? t("dashboard:competitionFlow.sideBlue")
    const loser = side === "home" ? home : away
    const winner = side === "home" ? away : home
    const ok = await feedback.confirm({
      title: t("dashboard:competitionFlow.node.ffConfirmTitle", { team: loser }),
      description: t("dashboard:competitionFlow.node.wbdConfirm", { winner, loser }),
      confirmLabel: t("dashboard:matches.forfeitConfirm", { team: loser }),
      destructive: true,
    })
    if (!ok) return
    try {
      await forfeitLobby(String(lobby.id), { side })
      notify.success(t("dashboard:competitionFlow.node.forfeited", { team: loser }))
      void qc.invalidateQueries({ queryKey: ["matches", edition_id] })
      void qc.invalidateQueries({ queryKey: ["lobbies", edition_id] })
    } catch (error) {
      notify.error(error)
    }
  }

  function menuFor(match: Row): RowAction[] {
    const lobby = lobbyForMatch(match)
    const lobbyId = lobby ? String(lobby.id) : idOf(match, "lobby_id")
    const stream = streamUrlOf(match)
    const nodeId = lobby ? lobbyNodeId(lobby) : ""
    const bracketId = lobby ? String(readLobbySettings(lobby.settings).bracket_id ?? "") : ""
    const finished = ["completed", "finished", "closed", "forfeit"].includes(
      String(match.status ?? "").toLowerCase(),
    )
    // Open CTA lives on the card; menu only keeps secondary / delicate actions.
    return [
      ...(nodeId
        ? [
            {
              key: "rundown",
              label: t("dashboard:matches.openRundown"),
              href: `${editionBase}/bracket?${bracketId ? `bracket=${bracketId}&` : ""}node=${nodeId}`,
              variant: "outline" as const,
            },
          ]
        : []),
      ...(stream
        ? [{ key: "stream", label: t("dashboard:matches.seeStream"), href: stream, variant: "outline" as const }]
        : []),
      ...(idOf(match, "home_team_id") && idOf(match, "away_team_id")
        ? [{
            key: "streaming-file",
            label: t("dashboard:matches.streamingFile"),
            href: matchStreamingExportUrl(edition_id, String(match.id)),
            variant: "outline" as const,
          }]
        : []),
      {
        key: "meta",
        label: t("dashboard:matches.meta.edit"),
        onSelect: () => setMetaMatch(match),
        variant: "outline" as const,
        separated: true,
      },
      ...(!finished && lobbyId
        ? [
            {
              key: "ff-home",
              label: t("dashboard:matches.forfeitHome"),
              onSelect: () => void forfeitSide(match, "home"),
              destructive: true,
              separated: true,
            },
            {
              key: "ff-away",
              label: t("dashboard:matches.forfeitAway"),
              onSelect: () => void forfeitSide(match, "away"),
              destructive: true,
            },
          ]
        : []),
    ]
  }

  const filterOptions = {
    division: [
      { value: UNASSIGNED, label: t("dashboard:rows.unassigned") },
      ...divisionRows.map((row) => ({ value: String(row.id), label: labelOf(row) })),
    ],
    round: roundRows
      .filter((round) => !qualifierRoundIds.has(String(round.id)))
      .map((round) => ({ value: String(round.id), label: labelOf(round) })),
    status: (Array.isArray(matchPage.meta.facets?.statuses) ? matchPage.meta.facets.statuses : []).map((value) => ({
      value: String(value),
      label: statusText(t, "match", String(value)),
    })),
  }

  return {
    t,
    edition_id,
    divisionRows,
    qc,
    filters,
    paging,
    searchParams,
    lobbyOpen,
    setLobbyOpen,
    generateOpen,
    setGenerateOpen,
    setQualifierRoundId,
    metaMatch,
    setMetaMatch,
    assignedToMe,
    setAssignedToMe,
    upcomingOnly,
    setUpcomingOnly,
    timezone,
    editionBase,
    lobbyBase,
    edition,
    staffByUserId,
    showDivision,
    roundName,
    roundSettings,
    qualifierRounds,
    activeQualifierId,
    myUserId,
    matches,
    matchPage,
    teamById,
    teamName,
    sideMark,
    lobbyForMatch,
    qualifierLobbiesQuery,
    qualifierPage,
    allMatches,
    groups,
    qualifierLobbies,
    menuFor,
    filterOptions,
  }
}

export type MatchesPageModel = ReturnType<typeof useMatchesPage>
