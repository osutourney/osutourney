"use client"

import { isApiError } from "@osutourney/api-client"
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  LoadingState,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { editionTeamFormation } from "@osutourney/contracts"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { EntitySelect } from "@/components/entity-select"
import { rowTeamIcon, rowUserDisplayName, rowUserRank } from "@/components/entity"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { FormField } from "@/components/form-field"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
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
  assignPlayerTeam,
  getEdition,
  getTeamRecords,
  listPlayers,
  listTeams,
  transferPlayer,
  type RosterOverride,
} from "@/features/dashboard/api"
import { useEditionModules } from "@/features/dashboard/use-edition-modules"
import { listEditionDivisions } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { UNASSIGNED, facetValues } from "@/lib/list-filters"
import { statusText } from "@/components/status-chip"
import { useUrlFilters } from "@/lib/use-url-filters"
import { formatDateTime } from "@/lib/format-date"

type Row = Record<string, unknown>

const FILTER_KEYS = ["q", "division", "status"] as const

function divisionIdOf(row: Row): string | null {
  const id = row.division_id ?? row.divisionId
  return id == null ? null : String(id)
}

/** The roster, or the tier of the player in it, is at its maximum. */
function fullCode(error: unknown): "TEAM_FULL" | "TIER_FULL" | null {
  const code = isApiError(error) ? (error.body as { code?: string } | null)?.code : null
  return code === "TEAM_FULL" || code === "TIER_FULL" ? code : null
}

function teamIdOf(row: Row): string | null {
  const id = row.team_id ?? row.teamId
  return id == null ? null : String(id)
}

/**
 * Dashboard teams: view roster cards and assign / move registered players onto a team.
 * Creating, balancing, repairing, or deleting teams is intentionally out of scope here.
 */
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
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["teams", "players"], ["team", "roster", "player"])
  const { modules } = useEditionModules(edition_id, tournament_id)
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()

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

  const edition = useQuery({ queryKey: ["dash-edition", edition_id], queryFn: () => getEdition(edition_id) })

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

  const statusOptions = facetValues(page.meta.facets?.statuses, all, (row) => String(row.status ?? "")).map((value) => ({
    value,
    label: statusText(t, "team", value),
  }))
  const divisionOptions = [
    { value: UNASSIGNED, label: t("dashboard:rows.unassigned") },
    ...[...divisionName.entries()].map(([value, label]) => ({ value, label })),
  ]

  return (
    <EditionPageChrome
      title={t("dashboard:teams.title")}
      description={t("dashboard:teams.descriptionAssignOnly")}
      actions={edition.data && editionTeamFormation(edition.data) === "staff" ? (
        <Button variant="outline" render={<Link href={`${teamBase}/draft`} />}>
          {t("dashboard:teamDraft.title")}
        </Button>
      ) : undefined}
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
            description={t("dashboard:teams.emptyHintAssignOnly")}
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
            const record = recordByTeam.get(String(row.id))
            const seed = row.seed
            const averageRank = row.averageRank ?? row.average_rank ?? rowUserRank(row)
            const division = divisionIdOf(row)
            const countries = Array.isArray(row.countries) ? row.countries : []
            const primaryCountry = typeof countries[0] === "string" ? countries[0] : null
            const created = row.createdAt ?? row.created_at
            const settings =
              row.settings && typeof row.settings === "object" && !Array.isArray(row.settings)
                ? (row.settings as Record<string, unknown>)
                : {}
            const cover =
              (typeof settings.banner === "string" && settings.banner) ||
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
                    <RosterCardActionButton onClick={() => setAssignFor(row)}>
                      {t("dashboard:rowMenu.addPlayers")}
                    </RosterCardActionButton>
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

      <AssignOrMovePlayerDialog
        editionId={edition_id}
        team={assignFor}
        onClose={() => setAssignFor(null)}
        onDone={() => {
          void qc.invalidateQueries({ queryKey: ["teams", edition_id] })
          void qc.invalidateQueries({ queryKey: ["players", edition_id] })
        }}
      />
    </EditionPageChrome>
  )
}

/** Assign a free agent, or move a player from another team (with confirmation). */
function AssignOrMovePlayerDialog({
  editionId,
  team,
  onClose,
  onDone,
}: {
  editionId: string
  team: Row | null
  onClose: () => void
  onDone: () => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const feedback = useFeedback()
  const [playerId, setPlayerId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const teamId = team ? String(team.id) : ""
  const teamLabel = team ? labelOf(team) : ""

  const freeAgents = useQuery({
    queryKey: ["players", editionId, "without-team"],
    queryFn: () => listPlayers({ edition_id: editionId, withoutTeam: "true" }),
    enabled: Boolean(teamId),
  })
  const allPlayers = useQuery({
    queryKey: ["players", editionId, "assign-dialog"],
    queryFn: () => listPlayers({ edition_id: editionId, limit: "200" }),
    enabled: Boolean(teamId),
  })

  const freeRows = useMemo(() => asPagedList<Row>(freeAgents.data, 200).items, [freeAgents.data])
  const otherTeamRows = useMemo(() => {
    const page = asPagedList<Row>(allPlayers.data, 200)
    return page.items.filter((row) => {
      const current = teamIdOf(row)
      return current != null && current !== teamId
    })
  }, [allPlayers.data, teamId])

  const selected =
    [...freeRows, ...otherTeamRows].find((row) => String(row.id) === playerId) ?? null
  const selectedTeamId = selected ? teamIdOf(selected) : null
  const isMove = Boolean(selectedTeamId)

  async function submit() {
    if (!playerId || !teamId || !selected) return
    if (isMove) {
      const fromName = String(selected.team_name ?? selected.teamName ?? selectedTeamId ?? "")
      const ok = await feedback.confirm({
        title: t("dashboard:teams.changeTeamTitle", { name: rowUserDisplayName(selected) }),
        description: t("dashboard:teams.changeTeamBody", {
          from: fromName,
          to: teamLabel,
        }),
      })
      if (!ok) return
    } else {
      const ok = await feedback.confirm({
        title: t("dashboard:teams.assignPlayerTitle", { name: rowUserDisplayName(selected) }),
        description: t("dashboard:teams.assignPlayerBody", { team: teamLabel }),
      })
      if (!ok) return
    }

    const place = (override: RosterOverride = {}) =>
      isMove
        ? transferPlayer({ player_id: playerId, to_team_id: teamId, ...override })
        : assignPlayerTeam(playerId, { team_id: teamId, ...override })

    setBusy(true)
    try {
      try {
        await place()
      } catch (error) {
        const code = fullCode(error)
        if (!code) throw error
        const reason = await feedback.prompt({
          title: t("dashboard:teams.teamFullTitle", { team: teamLabel }),
          description: t(code === "TIER_FULL" ? "dashboard:teams.tierFullBody" : "dashboard:teams.teamFullBody", {
            name: rowUserDisplayName(selected),
            tier: String(selected?.tier ?? ""),
          }),
          placeholder: t("dashboard:teams.teamFullReason"),
          confirmLabel: t("dashboard:teams.teamFullConfirm"),
        })
        if (!reason?.trim()) return
        await place({ force: true, reason: reason.trim() })
      }
      notify.success(t(isMove ? "dashboard:teams.playerMoved" : "dashboard:teams.playerAdded"))
      setPlayerId(null)
      void freeAgents.refetch()
      void allPlayers.refetch()
      onDone()
      onClose()
    } catch (e) {
      notify.error(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={team !== null}
      onOpenChange={(open) => {
        if (!open) {
          setPlayerId(null)
          onClose()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("dashboard:teams.addPlayersTitle", { name: teamLabel })}
          </DialogTitle>
          <DialogDescription>{t("dashboard:teams.addPlayersHintAssignOrMove")}</DialogDescription>
        </DialogHeader>
        <Stack spacing="loose">
          <FormField label={t("dashboard:teams.playerToAdd")}>
            <EntitySelect
              value={playerId}
              onValueChange={setPlayerId}
              placeholder={t("dashboard:teams.playerToAdd")}
              options={[
                ...freeRows.map((row) => ({
                  value: String(row.id),
                  label: `${rowUserDisplayName(row)} · ${t("dashboard:rows.freeAgent")}`,
                })),
                ...otherTeamRows.map((row) => ({
                  value: String(row.id),
                  label: `${rowUserDisplayName(row)} · ${String(row.team_name ?? row.teamName ?? teamIdOf(row) ?? "")}`,
                })),
              ]}
            />
          </FormField>
          {freeAgents.isLoading || allPlayers.isLoading ? <LoadingState /> : null}
          {!freeAgents.isLoading &&
          !allPlayers.isLoading &&
          freeRows.length === 0 &&
          otherTeamRows.length === 0 ? (
            <EmptyState title={t("dashboard:teams.emptyFreeAgents")} />
          ) : null}
          <Toolbar>
            <Button variant="outline" onClick={onClose}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button disabled={!playerId} loading={busy} onClick={() => void submit()}>
              {isMove ? t("dashboard:teams.changeTeam") : t("dashboard:teams.addPlayer")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
