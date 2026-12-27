"use client"

import {
  FilterBar,
  FilterField,
  Input,
  Panel,
  Stat,
  Text,
} from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { DataTable } from "@/components/data-table"
import { EntitySelect } from "@/components/entity-select"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { StatusChip } from "@/components/status-chip"
import { ListPagination } from "@/components/list-pagination"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { listFailedJobs } from "@/features/ops/api"
import { formatOpsDate } from "@/features/ops/ops-rows"
import { formatCell } from "@/lib/format-record"

export default function OpsJobsPage() {
  const { t } = useSiteI18n()
  const [q, setQ] = useState("")
  const [status, setStatus] = useState<string | null>("failed")
  const paging = useListPage()
  const query = useQuery({
    queryKey: ["ops-jobs", status, q, paging.page, paging.limit],
    queryFn: () =>
      listFailedJobs({
        ...(status && status !== "all" ? { status } : {}),
        q,
        page: paging.page,
        limit: paging.limit,
      }),
  })
  const page = useMemo(() => asPagedList(query.data, paging.limit), [query.data, paging.limit])
  const rows = page.items

  return (
    <OpsPageChrome
      title={t("dashboard:ops.jobsTitle")}
      crumb={t("dashboard:ops.jobsTitle")}
      description={t("dashboard:ops.jobsDescription")}
    >
      <div className="page-grid page-grid--cards">
        <Panel variant="glass" tight>
          <Stat label={t("dashboard:ops.jobsTitle")} value={page.meta.total} size="sm" />
        </Panel>
        <Panel variant="glass" tight>
          <Stat
            label={t("dashboard:ops.showingCount", {
              shown: rows.length,
              total: page.meta.total,
            })}
            value={rows.length}
            size="sm"
          />
        </Panel>
      </div>

      <FilterBar
        onReset={() => {
          setQ("")
          setStatus("failed")
          paging.setPage(1)
        }}
      >
        <FilterField>
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              paging.setPage(1)
            }}
            placeholder={t("dashboard:ops.filterSearch")}
          />
        </FilterField>
        <FilterField>
          <EntitySelect
            value={status}
            onValueChange={(value) => {
              setStatus(value)
              paging.setPage(1)
            }}
            placeholder={t("dashboard:ops.filterStatus")}
            options={[
              { value: "failed", label: t("dashboard:ops.statusFailed") },
              { value: "completed", label: t("dashboard:ops.statusCompleted") },
              { value: "running", label: t("dashboard:ops.statusRunning") },
              { value: "all", label: t("dashboard:ops.filterAll") },
            ]}
          />
        </FilterField>
      </FilterBar>

      <DataTable
        loading={query.isLoading}
        error={query.error ? t("dashboard:ops.listLoadFailed") : null}
        rows={rows}
        emptyTitle={t("dashboard:ops.noJobs")}
        emptyDescription={t("dashboard:ops.listEmptyDescription")}
        columns={[
          {
            key: "job",
            header: t("dashboard:ops.colJob"),
            cell: (row) => formatCell(row.jobName ?? row.job_name),
          },
          {
            key: "status",
            header: t("dashboard:common.colStatus"),
            cell: (row) => <StatusChip status={String(row.status ?? "")} />,
          },
          {
            key: "attempts",
            header: t("dashboard:ops.colAttempts"),
            cell: (row) => formatCell(row.attempts),
          },
          {
            key: "error",
            header: t("dashboard:ops.colError"),
            cell: (row) => (
              <Text muted>
                {String(row.error ?? "—").slice(0, 120)}
              </Text>
            ),
          },
          {
            key: "when",
            header: t("dashboard:ops.colWhen"),
            cell: (row) => (
              <Text muted>
                {formatOpsDate(
                  row.finishedAt ?? row.finished_at ?? row.startedAt ?? row.createdAt,
                )}
              </Text>
            ),
          },
        ]}
      />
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
    </OpsPageChrome>
  )
}
