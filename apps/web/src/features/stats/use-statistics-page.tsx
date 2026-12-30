"use client"

import type { PlayerListItemView, TeamListItemView } from "@osutourney/contracts/entity-views"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo } from "react"
import { rowUserDisplayName } from "@/components/entity"
import { type RowAction } from "@/components/list-row"
import { labelOf } from "@/components/resource-list"
import {
  getDraftStats,
  getEdition,
  getScoreStats,
  listPlayers,
  listTeams,
} from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { filterByText } from "@/lib/list-filters"
import { rowsOf, asPagedList, slicePaged } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"
import { listRounds } from "@/features/competition/api"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { toEntityId } from "@/lib/public-id"
import { env } from "@/lib/env"
import { EMPTY_STATS, formatScore } from "@/features/stats/statistics-model"

export function useStatisticsPage() {
  const { t } = useSiteI18n()
  const { edition_id } = useParams<{ edition_id: string }>()
  const filters = useUrlFilters(["q", "round"] as const, { searchKey: "q" })
  const paging = useListPage()
  const roundFilter = filters.values.round

  const teams = useQuery({ queryKey: ["teams", edition_id], queryFn: () => listTeams({ edition_id }) })
  const players = useQuery({ queryKey: ["players", edition_id], queryFn: () => listPlayers({ edition_id }) })
  const scores = useQuery({ queryKey: ["score-stats", edition_id, roundFilter], queryFn: () => getScoreStats(edition_id, roundFilter || undefined) })

  const edition = useQuery({ queryKey: ["dash-edition", edition_id], queryFn: () => getEdition(edition_id) })
  const slotColors = useMemo(
    () => resolveSlotColors(readEditionSettings(edition.data?.settings)),
    [edition.data?.settings],
  )
  const draft = useQuery({ queryKey: ["draft-stats", edition_id], queryFn: () => getDraftStats(edition_id) })
  const rounds = useQuery({ queryKey: ["rounds", edition_id], queryFn: () => listRounds(toEntityId(edition_id)) })
  const draftSlots = useMemo(() => {
    const data = draft.data
    if (!data) return []
    if (!roundFilter) return data.slots
    return data.rounds.find((row) => String(row.round_id) === roundFilter)?.slots ?? []
  }, [draft.data, roundFilter])
  const roundOptions = useMemo(
    () => (rowsOf(rounds.data)).map((round) => ({ value: String(round.id), label: labelOf(round) })),
    [rounds.data],
  )
  const stats = scores.data ?? EMPTY_STATS
  const allTeamRows = useMemo(() => asPagedList<TeamListItemView>(teams.data ?? []).items, [teams.data])
  const teamRows = useMemo(
    () => filterByText(allTeamRows, filters.values.q, (row) => [labelOf(row)]),
    [allTeamRows, filters.values.q],
  )
  const playerRows = useMemo(() => asPagedList<PlayerListItemView>(players.data ?? []).items, [players.data])
  const teamName = useMemo(
    () => new Map(allTeamRows.map((team) => [String(team.id), labelOf(team)])),
    [allTeamRows],
  )
  const playerById = useMemo(
    () => new Map(playerRows.map((player) => [String(player.id), player])),
    [playerRows],
  )
  const scoreByTeam = useMemo(
    () => new Map(stats.teams.map((team) => [String(team.team_id), team])),
    [stats.teams],
  )

  const playerName = (id: number) => {
    const player = playerById.get(String(id))
    return player ? rowUserDisplayName(player) : String(id)
  }
  const teamLabel = (id: number | null) => (id == null ? "—" : (teamName.get(String(id)) ?? String(id)))

  const exportActions: RowAction[] = (["players", "teams", "stats", "seeds"] as const).flatMap((kind) =>
    (["csv", "json"] as const).map((format) => ({
      key: `${kind}-${format}`,
      label: `${t(`dashboard:stats.export.${kind}`)} (${format.toUpperCase()})`,
      href: `${env.NEXT_PUBLIC_API_URL}/dashboard/editions/${edition_id}/export/${kind}?format=${format}`,
    })),
  )

  // Rank of each team per slot (best average first) and the mean of its slot averages.
  const slotRank = useMemo(() => {
    const ranks = new Map<string, Map<string, number>>()
    for (const slot of stats.slots) {
      const ordered = stats.teams
        .filter((team) => team.slots[slot])
        .sort((a, b) => (b.slots[slot]?.average ?? 0) - (a.slots[slot]?.average ?? 0))
      ranks.set(slot, new Map(ordered.map((team, index) => [String(team.team_id), index + 1])))
    }
    return ranks
  }, [stats])
  const teamAverage = (id: string) => {
    const values = Object.values(scoreByTeam.get(id)?.slots ?? {}).map((slot) => slot.average)
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
  }
  const rankedTeams = useMemo(
    () =>
      [...teamRows].sort((a, b) => (teamAverage(String(b.id)) ?? -1) - (teamAverage(String(a.id)) ?? -1)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [teamRows, scoreByTeam],
  )
  const teamPage = useMemo(
    () => slicePaged(rankedTeams, paging.page, paging.limit),
    [rankedTeams, paging.page, paging.limit],
  )
  const playerRanking = useMemo(
    () => [...stats.players].sort((a, b) => Number(b.average) - Number(a.average)).map((row) => String(row.player_id)),
    [stats.players],
  )
  const query = filters.values.q.trim().toLowerCase()
  const matchesQuery = (name: string) => !query || name.toLowerCase().includes(query)
  const rankedPlayers = useMemo(
    () =>
      stats.players
        .map((row) => ({ ...row, id: String(row.player_id) }))
        .filter((row) => matchesQuery(playerName(Number(row.player_id))))
        .sort((a, b) => Number(b.average) - Number(a.average)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stats.players, query, playerById],
  )
  const playerPage = useMemo(
    () => slicePaged(rankedPlayers, paging.page, paging.limit),
    [rankedPlayers, paging.page, paging.limit],
  )
  const slotCell = (teamId: string, slot: string) => {
    const value = scoreByTeam.get(teamId)?.slots[slot]
    if (!value) return "—"
    return (
      <span>
        <strong>#{slotRank.get(slot)?.get(teamId) ?? "—"}</strong> {formatScore(value.average)}
      </span>
    )
  }

  return {
    t,
    filters,
    paging,
    roundFilter,
    teams,
    players,
    scores,
    slotColors,
    draft,
    draftSlots,
    roundOptions,
    stats,
    playerById,
    playerName,
    teamLabel,
    exportActions,
    teamAverage,
    rankedTeams,
    teamPage,
    playerRanking,
    matchesQuery,
    playerPage,
    slotCell,
  }
}

export type StatisticsPageModel = ReturnType<typeof useStatisticsPage>
