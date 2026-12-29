"use client"

import type { PlayerListItemView, TeamListItemView } from '@osutourney/contracts/entity-views';
import { readRosterRules } from '@osutourney/contracts/roster-rules';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  LoadingState,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import {
  rowUserAvatar,
  rowUserCountry,
  rowUserDisplayName,
  rowUserOsuId,
  rowUserRank,
} from "@/components/entity"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { RowMenu, type RowAction } from "@/components/list-row"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import {
  RosterCard,
  RosterCardActionButton,
  RosterCardActions,
  RosterCardChip,
  RosterCardGrid,
} from "@/components/roster-card"
import {
  enqueueRefreshPlayerStats,
  getEdition,
  getJobRun,
  getTeamRecords,
  listPlayers,
  listTeams,
  patchPlayerStatus,
  releasePlayer,
  transferPlayer,
} from "@/features/dashboard/api"
import { useEditionCan } from "@/features/dashboard/use-edition-access"
import { useEditionModules } from "@/features/dashboard/use-edition-modules"
import { listEditionDivisions } from "@/features/divisions/api"
import { AssignDivisionDialog } from "@/features/divisions/assign-division-dialog"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { statusText } from "@/components/status-chip"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { PlayerScreeningDialog } from "@/features/screening/player-screening-dialog"
import { PlayerTierDialog, RatingsImportDialog } from "@/features/screening/player-stats-dialogs"
import { FREE_AGENT, NO_TIER, UNASSIGNED, facetValues } from "@/lib/list-filters"
import { useUrlFilters } from "@/lib/use-url-filters"
import { formatDateTime } from "@/lib/format-date"

type Row = Record<string, unknown>

const FILTER_KEYS = ["q", "division", "team", "tier", "status"] as const
const JOB_ENDED = new Set(["completed", "failed"])

function divisionIdOf(row: Row): string | null {
  const id = row.division_id ?? row.divisionId
  return id == null ? null : String(id)
}

function teamIdOf(row: Row): string | null {
  const id = row.team_id ?? row.teamId
  return id == null ? null : String(id)
}

function formatNumber(value: unknown, lng: string): string {
  return typeof value === "number" ? value.toLocaleString(lng, { maximumFractionDigits: 2 }) : "—"
}

export default function PlayersPage() {
  const { t } = useSiteI18n()
  const router = useRouter()
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  const playersBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/players`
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

  return (
    <EditionPageChrome
      title={t("dashboard:players.title")}
      description={t("dashboard:players.description")}
      actions={
        <Toolbar>
          {canManageStats && page.meta.total > 0 ? (
            <Button variant="outline" loading={refreshJob !== null} onClick={() => void refreshStats()}>
              {refreshOutput?.total
                ? t("dashboard:playerStats.refreshing", { done: refreshOutput.done ?? 0, total: refreshOutput.total })
                : t("dashboard:playerStats.refresh")}
            </Button>
          ) : null}
          {canManageStats && rosterRules ? (
            <Button variant="outline" onClick={() => setRatingsOpen(true)}>
              {t("dashboard:playerStats.ratingsTitle")}
            </Button>
          ) : null}
          <Button variant="outline" onClick={exportCsv} disabled={!rows.length}>
            {t("dashboard:rowMenu.exportCsv")}
          </Button>
        </Toolbar>
      }
    >
      <Stack spacing="loose">
        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:players.filterPlaceholder")}
          activeCount={filters.activeCount}
          onClear={filters.clear}
        >
          {modules.multiDivision ? (
            <FilterSelect
              label={t("dashboard:rows.division")}
              value={filters.values.division}
              onChange={(division) => filters.set({ division })}
              options={divisionOptions}
            />
          ) : null}
          <FilterSelect
            label={t("dashboard:rows.team")}
            value={filters.values.team}
            onChange={(team) => filters.set({ team })}
            options={teamOptions}
          />
          {rosterRules?.tiers.length ? (
            <FilterSelect
              label={t("dashboard:playerStats.tier")}
              value={filters.values.tier}
              onChange={(tier) => filters.set({ tier })}
              options={[
                ...rosterRules.tiers.map(({ name }) => ({ value: name, label: name })),
                { value: NO_TIER, label: t("dashboard:playerStats.noTier") },
              ]}
            />
          ) : null}
          <FilterSelect
            label={t("dashboard:common.colStatus")}
            value={filters.values.status}
            onChange={(status) => filters.set({ status })}
            options={statusOptions}
          />
        </ListFilters>

        {query.isLoading ? <LoadingState /> : null}
        {query.isError ? (
          <EmptyState title={t("dashboard:list.loadFailed")}>
            <Button variant="outline" onClick={() => query.refetch()}>
              {t("dashboard:list.retry")}
            </Button>
          </EmptyState>
        ) : null}
        {!query.isLoading && !query.isError && page.meta.total === 0 && filters.activeCount === 0 && !filters.values.q ? (
          <EmptyState
            title={t("dashboard:players.empty")}
            description={t("dashboard:players.emptyHint")}
          />
        ) : null}
        {page.meta.total > 0 ? <ListCount shown={rows.length} total={page.meta.total} /> : null}
        {!query.isLoading && page.meta.total === 0 && (filters.activeCount > 0 || filters.values.q) ? (
          <EmptyState title={t("dashboard:list.emptyFiltered")}>
            <Button variant="outline" onClick={filters.clear}>
              {t("dashboard:list.clearFilters")}
            </Button>
          </EmptyState>
        ) : null}

        <RosterCardGrid>
          {rows.map((row) => {
            const team = teamIdOf(row)
            const record = team ? recordByTeam.get(team) : undefined
            const division = divisionIdOf(row)
            const country = rowUserCountry(row)
            const joined = row.joinedAt ?? row.createdAt
            return (
              <RosterCard
                key={String(row.id)}
                coverUrl={"coverUrl" in row ? row.coverUrl : null}
                avatarUrl={rowUserAvatar(row)}
                title={rowUserDisplayName(row)}
                subtitle={
                  team
                    ? String(row.team_name ?? teamName.get(team) ?? team)
                    : t("dashboard:rows.freeAgent")
                }
                country={country}
                status={String(row.status ?? "registered")}
                statusKind="player"
                onClick={() => router.push(`${playersBase}/${String(row.id)}`)}
                stats={[
                  { label: t("dashboard:rows.rank"), value: rowUserRank(row) ?? "—" },
                  ...(rosterRules?.bws ? [{ label: "BWS", value: formatNumber(row.bws, lng) }] : []),
                  ...(usesRating
                    ? [{ label: t("dashboard:playerStats.rating"), value: formatNumber(row.rating, lng) }]
                    : []),
                  {
                    label: t("dashboard:rows.teamRecord"),
                    value: record ? `${record.wins}-${record.losses}` : "—",
                  },
                  {
                    label: t("dashboard:players.joinedAt"),
                    value: joined ? formatDateTime(String(joined)) : "—",
                  },
                ]}
                meta={
                  <>
                    {rosterRules?.tiers.length ? (
                      <RosterCardChip>
                        {row.tier ? String(row.tier) : t("dashboard:playerStats.noTier")}
                      </RosterCardChip>
                    ) : null}
                    {modules.multiDivision ? (
                      <RosterCardChip>
                        {division
                          ? (divisionName.get(division) ?? division)
                          : t("dashboard:rows.unassigned")}
                      </RosterCardChip>
                    ) : null}
                    {rowUserOsuId(row) ? <RosterCardChip>osu! {rowUserOsuId(row)}</RosterCardChip> : null}
                  </>
                }
                actions={
                  <RosterCardActions>
                    {canScreen ? (
                      <RosterCardActionButton
                        variant="default"
                        onClick={() => setScreenFor(row)}
                      >
                        {t("dashboard:rowMenu.screen")}
                      </RosterCardActionButton>
                    ) : canCheckIn(row) ? (
                      <RosterCardActionButton
                        variant="default"
                        onClick={() => void checkIn(row)}
                      >
                        {t("dashboard:rowMenu.checkIn")}
                      </RosterCardActionButton>
                    ) : (
                      <RosterCardActionButton
                        variant="outline"
                        render={<Link href={`${playersBase}/${String(row.id)}`} />}
                      >
                        {t("dashboard:players.openDetails")}
                      </RosterCardActionButton>
                    )}
                    <RowMenu actions={menuFor(row)} />
                  </RosterCardActions>
                }
              />
            )
          })}
        </RosterCardGrid>
        <ListPagination
          page={page.meta.page}
          limit={page.meta.limit}
          total={page.meta.total}
          pages={page.meta.pages}
          shown={rows.length}
          disabled={query.isFetching}
          onPageChange={paging.setPage}
          onLimitChange={paging.setLimit}
        />
      </Stack>

      <AssignDivisionDialog
        editionId={edition_id}
        type="player"
        entry={
          assignFor
            ? { id: String(assignFor.id), name: rowUserDisplayName(assignFor), divisionId: divisionIdOf(assignFor) }
            : null
        }
        open={assignFor !== null}
        onOpenChange={(open) => !open && setAssignFor(null)}
        onAssigned={refresh}
      />

      <PlayerScreeningDialog
        editionId={edition_id}
        player={screenFor}
        playerName={screenFor ? rowUserDisplayName(screenFor) : ""}
        screeningsHref={`/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/screenings`}
        open={screenFor !== null}
        onOpenChange={(open) => !open && setScreenFor(null)}
        onDone={refresh}
      />

      <RatingsImportDialog editionId={edition_id} open={ratingsOpen} onOpenChange={setRatingsOpen} onDone={refresh} />
      <PlayerTierDialog
        player={tierFor}
        playerName={tierFor ? rowUserDisplayName(tierFor) : ""}
        rules={rosterRules}
        onOpenChange={(open) => !open && setTierFor(null)}
        onDone={refresh}
      />

      <TransferDialog
        player={transferFor}
        onClose={() => setTransferFor(null)}
        onDone={refresh}
      />
    </EditionPageChrome>
  )
}

function TransferDialog({
  player,
  onClose,
  onDone,
}: {
  player: Row | null
  onClose: () => void
  onDone: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const [teamId, setTeamId] = useState("")
  const [teamLabel, setTeamLabel] = useState("")
  const [asReserve, setAsReserve] = useState(false)

  async function transfer() {
    if (!player || !teamId) return
    const from =
      teamIdOf(player) == null
        ? t("dashboard:rows.freeAgent")
        : String(player.team_name ?? player.teamName ?? teamIdOf(player) ?? "")
    const ok = await feedback.confirm({
      title: t("dashboard:teams.changeTeamTitle", { name: rowUserDisplayName(player) }),
      description: t("dashboard:teams.changeTeamBody", { from, to: teamLabel || teamId }),
    })
    if (!ok) return
    try {
      await transferPlayer({ player_id: String(player.id), to_team_id: teamId, as_reserve: asReserve })
      notify.success(t("dashboard:players.playerTransferred"))
      onDone()
      onClose()
    } catch (e) {
      notify.error(e)
    }
  }

  return (
    <Dialog open={player !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("dashboard:players.transferTitle", { name: player ? rowUserDisplayName(player) : "" })}
          </DialogTitle>
        </DialogHeader>
        <Stack spacing="loose">
          <CatalogSearch
            resource="teams"
            placeholder={t("dashboard:players.destinationTeam")}
            valueLabel={teamLabel}
            onSelect={(item) => {
              setTeamId(item.id)
              setTeamLabel(String(item.label ?? item.name ?? item.id))
            }}
          />
          <label className="discord-setup-editor__row" style={{ border: "none", padding: 0 }}>
            <Checkbox
              checked={asReserve}
              onCheckedChange={(checked) => setAsReserve(checked === true)}
            />
            <Text>{t("dashboard:players.asReserve")}</Text>
          </label>
          <Toolbar>
            <Button variant="outline" onClick={onClose}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button disabled={!teamId} onClick={() => transfer()}>
              {t("dashboard:rowMenu.transfer")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
