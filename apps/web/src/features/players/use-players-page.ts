"use client"

import { useTournamentGuildId } from "@/hooks/use-tournament-guild"
import type { PlayerListItemView, TeamListItemView } from "@osutourney/contracts/entity-views"
import { readRosterRules } from "@osutourney/rules/roster-rules"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import {
  rowUserCountry,
  rowUserDisplayName,
  rowUserOsuId,
  rowUserRank,
} from "@/components/entity"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { type RowAction } from "@/components/list-row"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import {
  enqueueRefreshPlayerStats,
  getEdition,
  getJobRun,
  getTeamRecords,
  listPlayers,
  listTeams,
  patchPlayerStatus,
  releasePlayer,
} from "@/lib/dashboard-api"
import { useEditionCan } from "@/hooks/use-edition-access"
import { useEditionModules } from "@/hooks/use-edition-modules"
import { listEditionDivisions } from "@/lib/divisions-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { statusText } from "@/components/status-chip"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { FREE_AGENT, UNASSIGNED, facetValues } from "@/lib/list-filters"
import { useUrlFilters } from "@/lib/use-url-filters"
import { FILTER_KEYS, type Row, JOB_ENDED, teamIdOf } from "@/features/players/players-model"

export function usePlayersPage() {
  const { t } = useSiteI18n()
  const router = useRouter()
  const { lng, tournament_id, edition_id } = useParams<{
    lng: string
    tournament_id: string
    edition_id: string
  }>()
  const guild_id = useTournamentGuildId(tournament_id)
  const playersBase = `/${lng}/dashboard/${tournament_id}/${edition_id}/players`
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["players", "teams"], ["player", "roster", "invite", "team"])
  const { modules } = useEditionModules(edition_id, tournament_id)
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()

  const [assignFor, setAssignFor] = useState<Row | null>(null)
  const [transferFor, setTransferFor] = useState<Row | null>(null)
  const [screenFor, setScreenFor] = useState<Row | null>(null)
  const [tierFor, setTierFor] = useState<Row | null>(null)
  const [ratingsOpen, setRatingsOpen] = useState(false)
  const [refreshJob, setRefreshJob] = useState<string | null>(null)

  // Players are screened in place while the edition is in its screening stage.
  const edition = useQuery({ queryKey: ["dash-edition", edition_id], queryFn: () => getEdition(edition_id) })
  const canScreen = useEditionCan(edition_id, ["manageScreenings"]) && String(edition.data?.status ?? "") === "screening"
  const canManageRoster = useEditionCan(edition_id, ["manageScopedRoster", "manageAll"])
  const canManageStats = useEditionCan(edition_id, ["manageScreenings"])
  const rosterRules = useMemo(() => readRosterRules(edition.data?.settings), [edition.data])
  const usesRating = rosterRules?.metric === "rating"

  const query = useQuery({
    queryKey: ["players", edition_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listPlayers(
        withPageParams(
          {
            edition_id,
            q: filters.values.q,
            division: filters.values.division,
            team: filters.values.team,
            tier: filters.values.tier,
            status: filters.values.status,
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const teams = useQuery({
    queryKey: ["teams", edition_id],
    queryFn: () => listTeams({ edition_id }),
  })
  const records = useQuery({
    queryKey: ["team-records", edition_id],
    queryFn: () => getTeamRecords(edition_id),
  })
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(edition_id),
    enabled: modules.multiDivision,
  })

  const refresh = () => void qc.invalidateQueries({ queryKey: ["players", edition_id] })

  const refreshRun = useQuery({
    queryKey: ["job-run", refreshJob],
    queryFn: () => getJobRun(refreshJob!, edition_id),
    enabled: refreshJob !== null,
    refetchInterval: (state) => (JOB_ENDED.has(String(state.state.data?.status)) ? false : 5_000),
  })
  const refreshStatus = refreshJob === null ? null : (refreshRun.data?.status ?? "queued")
  const refreshOutput = refreshRun.data?.output
  useEffect(() => {
    if (refreshStatus !== "completed" && refreshStatus !== "failed") return
    if (refreshStatus === "failed") notify.error(new Error(t("dashboard:playerStats.refreshFailed")))
    else {
      notify.success(t("dashboard:playerStats.refreshDone", {
        done: (refreshOutput?.done ?? 0) - (refreshOutput?.failed ?? 0),
        total: refreshOutput?.total ?? 0,
      }))
    }
    setRefreshJob(null)
    void qc.invalidateQueries({ queryKey: ["players", edition_id] })
  }, [refreshStatus, refreshOutput, notify, t, qc, edition_id])

  async function refreshStats() {
    try {
      setRefreshJob(String((await enqueueRefreshPlayerStats(edition_id)).id))
      notify.info(t("dashboard:playerStats.refreshStarted"))
    } catch (error) {
      notify.error(error)
    }
  }

  const page = useMemo(() => asPagedList<PlayerListItemView>(query.data, paging.limit), [query.data, paging.limit])
  const all = page.items
  const teamRows = useMemo(() => asPagedList<TeamListItemView>(teams.data ?? []).items, [teams.data])
  const teamName = useMemo(
    () => new Map(teamRows.map((team) => [String(team.id), labelOf(team)])),
    [teamRows],
  )
  const recordByTeam = useMemo(
    () => new Map((records.data ?? []).map((record) => [String(record.team_id), record])),
    [records.data],
  )
  const divisionName = useMemo(
    () =>
      new Map(
        (divisions.data ?? []).map((value) => {
          const division = value as Row
          return [String(division.id), String(division.name ?? division.slug ?? division.id)]
        }),
      ),
    [divisions.data],
  )

  const rows = all

  async function release(row: Row) {
    const ok = await feedback.confirm({
      title: t("dashboard:rowMenu.releaseTitle", { name: rowUserDisplayName(row) }),
      destructive: true,
    })
    if (!ok) return
    try {
      await releasePlayer(String(row.id))
      notify.success(t("dashboard:players.released"))
      refresh()
    } catch (e) {
      notify.error(e)
    }
  }

  async function checkIn(row: Row) {
    try {
      await patchPlayerStatus(String(row.id), "checked_in")
      notify.success(t("dashboard:players.checkedIn"))
      refresh()
    } catch (e) {
      notify.error(e)
    }
  }

  function canCheckIn(row: Row): boolean {
    const status = String(row.status ?? "")
    return status !== "checked_in" && status !== "eliminated" && !canScreen
  }

  function menuFor(row: Row): RowAction[] {
    return [
      {
        key: "open",
        label: t("dashboard:players.openDetails"),
        onSelect: () => router.push(`${playersBase}/${String(row.id)}`),
      },
      ...(modules.multiDivision
        ? [{ key: "division", label: t("dashboard:rowMenu.assignDivision"), onSelect: () => setAssignFor(row) }]
        : []),
      ...(canManageRoster
        ? [{ key: "transfer", label: t("dashboard:rowMenu.transfer"), onSelect: () => setTransferFor(row) }]
        : []),
      ...(canManageRoster && rosterRules
        ? [{ key: "tier", label: t("dashboard:playerStats.edit"), onSelect: () => setTierFor(row) }]
        : []),
      ...(canCheckIn(row)
        ? [{ key: "checkin", label: t("dashboard:rowMenu.checkIn"), onSelect: () => void checkIn(row) }]
        : []),
      ...(teamIdOf(row) && canManageRoster
        ? [{
            key: "release",
            label: t("dashboard:rowMenu.release"),
            destructive: true,
            separated: true,
            onSelect: () => void release(row),
          }]
        : []),
    ]
  }

  async function exportCsv() {
    const exported = await listPlayers({
      edition_id,
      q: filters.values.q,
      division: filters.values.division,
      team: filters.values.team,
      tier: filters.values.tier,
      status: filters.values.status,
    })
    const exportRows = (Array.isArray(exported) ? exported : []) as Row[]
    const header = ["id", "name", "osu_id", "country", "rank", "bws", "rating", "tier", "status", "team_id"]
    const lines = [header.join(",")]
    for (const row of exportRows) {
      const cells = [
        row.id,
        rowUserDisplayName(row),
        rowUserOsuId(row),
        rowUserCountry(row),
        rowUserRank(row),
        row.bws,
        row.rating,
        row.tier,
        row.status,
        teamIdOf(row) ?? "",
      ].map((value) => `"${(value == null ? "" : String(value)).replaceAll('"', '""')}"`)
      lines.push(cells.join(","))
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `players-${edition_id}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const statusOptions = facetValues(page.meta.facets?.statuses, all, (row) => String(row.status ?? "")).map((value) => ({
    value,
    label: statusText(t, "player", value),
  }))
  const teamOptions = [
    { value: FREE_AGENT, label: t("dashboard:rows.freeAgent") },
    ...[...teamName.entries()].map(([value, label]) => ({ value, label })),
  ]
  const divisionOptions = [
    { value: UNASSIGNED, label: t("dashboard:rows.unassigned") },
    ...[...divisionName.entries()].map(([value, label]) => ({ value, label })),
  ]

  return {
    t,
    router,
    lng,
    guild_id,
    tournament_id,
    edition_id,
    playersBase,
    modules,
    filters,
    paging,
    assignFor,
    setAssignFor,
    transferFor,
    setTransferFor,
    screenFor,
    setScreenFor,
    tierFor,
    setTierFor,
    ratingsOpen,
    setRatingsOpen,
    refreshJob,
    canScreen,
    canManageStats,
    rosterRules,
    usesRating,
    query,
    refresh,
    refreshOutput,
    refreshStats,
    page,
    teamName,
    recordByTeam,
    divisionName,
    rows,
    checkIn,
    canCheckIn,
    menuFor,
    exportCsv,
    statusOptions,
    teamOptions,
    divisionOptions,
  }
}

export type PlayersPageModel = ReturnType<typeof usePlayersPage>
