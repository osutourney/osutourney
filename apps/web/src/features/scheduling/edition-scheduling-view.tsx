"use client"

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
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { ScheduleRequestCard } from "@/components/schedule-request-card"
import { DonorFeatureGateProvider } from "@/features/billing/donor-feature-gate"
import { humanizeOptionLabel } from "@/features/ops/ops-rows"
import { formatCell } from "@/lib/format-record"
import { AutoScheduleAction } from "@/features/scheduling/auto-schedule-action"
import { teamIdOf } from "@/features/scheduling/edition-scheduling-model"
import type { EditionSchedulingPageModel } from "@/features/scheduling/use-edition-scheduling-page"

export function EditionSchedulingView({ model }: { model: EditionSchedulingPageModel }) {
  const {
    t,
    guild_id,
    filters,
    paging,
    rejectId,
    setRejectId,
    rejectReason,
    setRejectReason,
    query,
    donorActive,
    approve,
    reject,
    autoSchedule,
    page,
    all,
    teamName,
    rows,
    statusOptions,
    teamOptions,
  } = model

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
