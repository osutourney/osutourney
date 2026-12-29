"use client"

import type { TeamListItemView } from '@osutourney/contracts/entity-views';
import type { ScheduleRequestView } from '@osutourney/contracts/read-views';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  LoadingState,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { ScheduleRequestCard } from "@/components/schedule-request-card"
import { getGuildBilling } from "@/features/billing/api"
import {
  DonorFeatureGateProvider,
  PremiumBadge,
  useRequireDonor,
} from "@/features/billing/donor-feature-gate"
import { autoScheduleEdition } from "@/features/competition/api"
import { listTeams } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { humanizeOptionLabel } from "@/features/ops/ops-rows"
import {
  approveScheduleRequest,
  listScheduleRequests,
  rejectScheduleRequest,
} from "@/features/sheets/api"
import { formatCell } from "@/lib/format-record"
import { optionValues } from "@/lib/list-filters"
import { useUrlFilters } from "@/lib/use-url-filters"

type Row = Record<string, unknown>

const FILTER_KEYS = ["q", "status", "team"] as const

function teamIdOf(row: Row): string | null {
  const id = row.team_id ?? row.teamId
  return id == null ? null : String(id)
}

function AutoScheduleAction({ pending, onRun }: { pending: boolean; onRun: () => void }) {
  const { t } = useSiteI18n()
  const requireDonor = useRequireDonor()
  return (
    <Button
      variant="outline"
      loading={pending}
      onClick={() => requireDonor(onRun)}
    >
      <Stack as="span" row spacing="tight" style={{ alignItems: "center" }}>
        <span>{t("dashboard:competitionFlow.autoSchedule")}</span>
        <PremiumBadge />
      </Stack>
    </Button>
  )
}

export default function EditionSchedulingPage() {
  const { t } = useSiteI18n()
  const { edition_id, guild_id } = useParams<{ edition_id: string; guild_id: string }>()
  const notify = useNotify()
  const qc = useQueryClient()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const [rejectId, setRejectId] = useState<number | null>(null)
  const [rejectReason, setRejectReason] = useState("")

  const query = useQuery({
    queryKey: ["schedule-requests", edition_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listScheduleRequests(
        withPageParams(
          {
            edition_id,
            q: filters.values.q,
            status: filters.values.status,
            team: filters.values.team,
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
  const billing = useQuery({
    queryKey: ["guild-billing", guild_id],
    queryFn: () => getGuildBilling(guild_id),
  })
  const donorActive = Boolean(billing.data?.donorActive ?? billing.data?.pro)

  const refresh = () => void qc.invalidateQueries({ queryKey: ["schedule-requests", edition_id] })

  const approve = useMutation({
    mutationFn: (id: number) => approveScheduleRequest(id),
    onSuccess: () => {
      notify.success(t("dashboard:scheduling.approved"))
      refresh()
    },
    onError: (e) => notify.error(e),
  })
  const reject = useMutation({
    mutationFn: () => {
      if (rejectId === null) throw new Error("missing request")
      return rejectScheduleRequest(rejectId, rejectReason)
    },
    onSuccess: () => {
      notify.success(t("dashboard:scheduling.rejected"))
      setRejectId(null)
      refresh()
    },
    onError: (e) => notify.error(e),
  })
  const autoSchedule = useMutation({
    mutationFn: () => autoScheduleEdition(edition_id),
    onSuccess: () => notify.success(t("dashboard:competition.autoScheduleQueued")),
    onError: (e) => notify.error(e),
  })

  const page = useMemo(() => asPagedList<ScheduleRequestView>(query.data, paging.limit), [query.data, paging.limit])
  const all = page.items
  const teamName = useMemo(
    () => new Map(asPagedList<TeamListItemView>(teams.data ?? []).items.map((team) => [String(team.id), labelOf(team)])),
    [teams.data],
  )

  const rows = all

  const statusOptions = optionValues(all, (row) => String(row.status ?? "")).map((value) => ({
    value,
    label: humanizeOptionLabel(value),
  }))
  const teamOptions = [...teamName.entries()].map(([value, label]) => ({ value, label }))

  return (
    <DonorFeatureGateProvider donorActive={donorActive} guildId={guild_id}>
    <EditionPageChrome
      title={t("dashboard:scheduling.title")}
      description={t("dashboard:scheduling.description")}
      actions={
        <AutoScheduleAction
          pending={autoSchedule.isPending}
          onRun={() => autoSchedule.mutate()}
        />
      }
    >
      <Stack spacing="loose">
        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:scheduling.searchPlaceholder")}
          activeCount={filters.activeCount}
          onClear={filters.clear}
        >
          <FilterSelect
            label={t("dashboard:common.colStatus")}
            value={filters.values.status}
            onChange={(status) => filters.set({ status })}
            options={statusOptions}
          />
          <FilterSelect
            label={t("dashboard:rows.team")}
            value={filters.values.team}
            onChange={(team) => filters.set({ team })}
            options={teamOptions}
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
        {!query.isLoading && !query.isError && all.length === 0 ? (
          <EmptyState
            title={t("dashboard:scheduling.empty")}
            description={t("dashboard:scheduling.emptyHint")}
          />
        ) : null}
        {page.meta.total > 0 ? <ListCount shown={rows.length} total={page.meta.total} /> : null}
        {all.length > 0 && rows.length === 0 ? (
          <EmptyState title={t("dashboard:list.emptyFiltered")}>
            <Button variant="outline" onClick={filters.clear}>
              {t("dashboard:list.clearFilters")}
            </Button>
          </EmptyState>
        ) : null}

        <div className="list-stack">
          {rows.map((row) => {
            const pending = String(row.status) === "pending"
            const team = teamIdOf(row)
            const id = Number(row.id)
            return (
              <ScheduleRequestCard
                key={String(row.id)}
                title={humanizeOptionLabel(row.type)}
                teamLabel={team ? (teamName.get(team) ?? team) : "—"}
                whenLabel={formatCell(
                  row.requestedAt ?? row.createdAt,
                )}
                status={String(row.status ?? "pending")}
                pending={pending}
                busy={approve.isPending && approve.variables === id}
                onApprove={() => approve.mutate(id)}
                onDeny={() => {
                  setRejectId(id)
                  setRejectReason("")
                }}
              />
            )
          })}
        </div>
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

      <Dialog open={rejectId !== null} onOpenChange={(open) => !open && setRejectId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:scheduling.deny")}</DialogTitle>
          </DialogHeader>
          <Stack spacing="tight">
            <Text muted>{t("dashboard:scheduling.reasonHint")}</Text>
            <Input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={t("dashboard:scheduling.reason")}
            />
            <Toolbar>
              <Button variant="destructive" loading={reject.isPending} onClick={() => reject.mutate()}>
                {t("dashboard:scheduling.deny")}
              </Button>
              <Button variant="outline" onClick={() => setRejectId(null)}>
                {t("dashboard:common.cancel")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </EditionPageChrome>
    </DonorFeatureGateProvider>
  )
}
