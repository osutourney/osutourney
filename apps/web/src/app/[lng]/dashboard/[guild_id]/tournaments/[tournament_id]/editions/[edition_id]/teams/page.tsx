"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  LoadingState,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { CatalogSearch } from "@/components/catalog-search"
import { DataTable } from "@/components/data-table"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { rowTeamIcon, rowUserDisplayName, rowUserRank } from "@/components/entity"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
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
  balanceFreeAgents,
  cancelTeamInvite,
  createTeam,
  createTeamInvite,
  deleteTeam,
  getTeamRecords,
  listTeamInvites,
  listTeams,
  repairRoster,
} from "@/features/dashboard/api"
import { useEditionModules } from "@/features/dashboard/use-edition-modules"
import { AssignDivisionDialog } from "@/features/divisions/assign-division-dialog"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { UNASSIGNED, optionValues } from "@/lib/list-filters"
import { useUrlFilters } from "@/lib/use-url-filters"
import { formatDateTime } from "@/lib/format-date"

type Row = Record<string, unknown>

const FILTER_KEYS = ["q", "division", "status"] as const

function divisionIdOf(row: Row): string | null {
  const id = row.division_id ?? row.divisionId
  return id == null ? null : String(id)
}

export default function TeamsPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  const teamBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/teams`
  const router = useRouter()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["teams", "team-invites", "players"], ["team", "invite", "roster", "player"])
  const { modules } = useEditionModules(edition_id, tournament_id)
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()

  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState("")
  const [invitesFor, setInvitesFor] = useState<Row | null>(null)
  const [assignFor, setAssignFor] = useState<Row | null>(null)

  const query = useQuery({
    queryKey: ["teams", edition_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listTeams(
        withPageParams(
          {
            edition_id,
            q: filters.values.q,
            division: filters.values.division,
            status: filters.values.status,
          },
          paging.page,
          paging.limit,
        ),
      ),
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

  const create = useMutation({
    mutationFn: () =>
      createTeam({
        edition_id,
        name: name.trim(),
      }),
    onSuccess: () => {
      notify.success(t("dashboard:teams.teamCreated"))
      setName("")
      setCreateOpen(false)
      void qc.invalidateQueries({ queryKey: ["teams", edition_id] })
    },
    onError: (e) => notify.error(e),
  })

  const page = useMemo(() => asPagedList<Row>(query.data, paging.limit), [query.data, paging.limit])
  const all = page.items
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

  async function remove(row: Row) {
    const ok = await feedback.confirm({
      title: t("dashboard:rowMenu.deleteTitle", { name: labelOf(row) }),
      description: t("dashboard:rowMenu.deleteBody"),
      destructive: true,
    })
    if (!ok) return
    try {
      await deleteTeam(String(row.id))
      notify.success(t("dashboard:common.deleted"))
      void qc.invalidateQueries({ queryKey: ["teams", edition_id] })
    } catch (e) {
      notify.error(e)
    }
  }

  function menuFor(row: Row): RowAction[] {
    return [
      ...(modules.multiDivision
        ? [{ key: "division", label: t("dashboard:rowMenu.assignDivision"), onSelect: () => setAssignFor(row) }]
        : []),
      {
        key: "delete",
        label: t("dashboard:rowMenu.delete"),
        destructive: true,
        separated: true,
        onSelect: () => void remove(row),
      },
    ]
  }

  const statusOptions = optionValues(all, (row) => String(row.status ?? "")).map((value) => ({
    value,
    label: value,
  }))
  const divisionOptions = [
    { value: UNASSIGNED, label: t("dashboard:rows.unassigned") },
    ...[...divisionName.entries()].map(([value, label]) => ({ value, label })),
  ]

  return (
    <EditionPageChrome
      title={t("dashboard:teams.title")}
      description={t("dashboard:teams.description")}
      actions={
        <Toolbar>
          <Button onClick={() => setCreateOpen(true)}>{t("dashboard:teams.create")}</Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void balanceFreeAgents({ edition_id })
                .then((result) => {
                  void qc.invalidateQueries({ queryKey: ["teams", edition_id] })
                  void qc.invalidateQueries({ queryKey: ["players", edition_id] })
                  const teamsCreated = Number(result?.teams_created ?? result?.teamsCreated ?? 0)
                  const playersAssigned = Number(
                    result?.players_assigned ?? result?.playersAssigned ?? 0,
                  )
                  const remaining = Number(result?.remaining ?? 0)
                  if (teamsCreated === 0 && playersAssigned === 0) {
                    notify.info(t("dashboard:teams.freeAgentsBalancedNone"))
                    return
                  }
                  notify.success(
                    t("dashboard:teams.freeAgentsBalancedDetail", {
                      teams: teamsCreated,
                      players: playersAssigned,
                      remaining,
                    }),
                  )
                })
                .catch((e) => notify.error(e))
            }
          >
            {t("dashboard:rowMenu.balanceFreeAgents")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void repairRoster({ edition_id })
                .then(() => notify.success(t("dashboard:teams.rosterRepairQueued")))
                .catch((e) => notify.error(e))
            }
          >
            {t("dashboard:rowMenu.repairRoster")}
          </Button>
        </Toolbar>
      }
    >
      <Stack spacing="loose">
        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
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
        {!query.isLoading && !query.isError && page.meta.total === 0 && !filters.values.q && filters.activeCount === 0 ? (
          <EmptyState
            title={t("dashboard:teams.empty")}
            description={t("dashboard:teams.emptyHint")}
          >
            <Button onClick={() => setCreateOpen(true)}>{t("dashboard:teams.create")}</Button>
          </EmptyState>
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
            const record = recordByTeam.get(String(row.id))
            const seed = row.seed
            const averageRank = row.averageRank ?? row.average_rank ?? rowUserRank(row)
            const division = divisionIdOf(row)
            const countries = Array.isArray(row.countries) ? row.countries : []
            const primaryCountry = typeof countries[0] === "string" ? countries[0] : null
            const created = row.createdAt ?? row.created_at
            const cover =
              (typeof row.banner === "string" && row.banner) ||
              (typeof row.coverUrl === "string" && row.coverUrl) ||
              (typeof row.logoUrl === "string" && row.logoUrl) ||
              rowTeamIcon(row)
            return (
              <RosterCard
                key={String(row.id)}
                coverUrl={typeof cover === "string" ? cover : null}
                avatarUrl={rowTeamIcon(row)}
                title={labelOf(row)}
                subtitle={
                  seed == null
                    ? t("dashboard:rows.noSeed")
                    : t("dashboard:rows.seed", { seed: String(seed) })
                }
                country={primaryCountry}
                status={String(row.status ?? "forming")}
                statusKind="team"
                stats={[
                  {
                    label: t("dashboard:rows.averageRank"),
                    value: String(averageRank ?? "—"),
                  },
                  {
                    label: t("dashboard:rows.record"),
                    value: record ? `${record.wins}-${record.losses}` : "—",
                  },
                  {
                    label: t("dashboard:rows.currentRound"),
                    value: record?.currentRound?.name ?? "—",
                  },
                  {
                    label: t("dashboard:teams.registeredAt"),
                    value: created ? formatDateTime(String(created)) : "—",
                  },
                ]}
                meta={
                  <>
                    <RosterCardChip>
                      {t("dashboard:rows.captain")}: {rowUserDisplayName(row)}
                    </RosterCardChip>
                    {modules.multiDivision ? (
                      <RosterCardChip>
                        {division
                          ? (divisionName.get(division) ?? division)
                          : t("dashboard:rows.unassigned")}
                      </RosterCardChip>
                    ) : null}
                  </>
                }
                onClick={() => router.push(`${teamBase}/${row.id}`)}
                actions={
                  <RosterCardActions>
                    <RosterCardActionButton
                      variant="default"
                      render={<Link href={`${teamBase}/${row.id}`} />}
                    >
                      {t("dashboard:common.open")}
                    </RosterCardActionButton>
                    <RosterCardActionButton onClick={() => setInvitesFor(row)}>
                      {t("dashboard:rowMenu.invites")}
                    </RosterCardActionButton>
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
        type="team"
        entry={
          assignFor
            ? { id: String(assignFor.id), name: labelOf(assignFor), divisionId: divisionIdOf(assignFor) }
            : null
        }
        open={assignFor !== null}
        onOpenChange={(open) => !open && setAssignFor(null)}
        onAssigned={() => void qc.invalidateQueries({ queryKey: ["teams", edition_id] })}
      />

      <TeamInvitesDialog team={invitesFor} onClose={() => setInvitesFor(null)} />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:teams.create")}</DialogTitle>
            <DialogDescription>{t("dashboard:teams.createHint")}</DialogDescription>
          </DialogHeader>
          <Stack spacing="tight">
            <FormField
              label={t("dashboard:teams.teamNamePlaceholder")}
              description={t("dashboard:teams.teamNameHint")}
            >
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("dashboard:teams.teamNamePlaceholder")}
              />
            </FormField>
            <Toolbar>
              <Button disabled={!name.trim()} loading={create.isPending} onClick={() => create.mutate()}>
                {t("dashboard:teams.create")}
              </Button>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                {t("dashboard:common.cancel")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </EditionPageChrome>
  )
}

function TeamInvitesDialog({ team, onClose }: { team: Row | null; onClose: () => void }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [userId, setUserId] = useState("")
  const [userLabel, setUserLabel] = useState("")
  const teamId = team ? String(team.id) : ""

  const invites = useQuery({
    queryKey: ["team-invites", teamId],
    queryFn: () => listTeamInvites(teamId),
    enabled: Boolean(teamId),
  })

  async function invite() {
    try {
      await createTeamInvite({ team_id: teamId, user_id: userId })
      notify.success(t("dashboard:teams.inviteCreated"))
      setUserId("")
      setUserLabel("")
      void qc.invalidateQueries({ queryKey: ["team-invites", teamId] })
    } catch (e) {
      notify.error(e)
    }
  }

  async function cancel(inviteId: string) {
    try {
      await cancelTeamInvite(inviteId)
      notify.success(t("dashboard:teams.inviteCancelled"))
      void qc.invalidateQueries({ queryKey: ["team-invites", teamId] })
    } catch (e) {
      notify.error(e)
    }
  }

  return (
    <Dialog open={team !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("dashboard:teams.invitesTitle", { name: team ? labelOf(team) : "" })}
          </DialogTitle>
        </DialogHeader>
        <Stack spacing="loose">
          <Toolbar>
            <CatalogSearch
              resource="users"
              placeholder={t("dashboard:teams.userToInvite")}
              valueLabel={userLabel}
              onSelect={(item) => {
                setUserId(item.id)
                setUserLabel(String(item.label ?? item.name ?? item.id))
              }}
            />
            <Button disabled={!userId} onClick={() => invite()}>
              {t("dashboard:teams.sendInvite")}
            </Button>
          </Toolbar>
          <DataTable
            loading={invites.isLoading}
            rows={(invites.data ?? []) as Row[]}
            emptyTitle={t("dashboard:teams.emptyInvites")}
            columns={[
              {
                key: "user",
                header: t("dashboard:common.colUser"),
                cell: (row) => String(row.user_id ?? row.userId ?? "—"),
              },
              {
                key: "status",
                header: t("dashboard:common.colStatus"),
                cell: (row) => String(row.status ?? "pending"),
              },
            ]}
            actions={(row) => (
              <Button size="sm" variant="destructive" onClick={() => cancel(String(row.id))}>
                {t("dashboard:common.cancel")}
              </Button>
            )}
          />
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
