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
import { statusText, StatusChip } from "@/components/status-chip"
import { ListPagination } from "@/components/list-pagination"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { listOpsServers } from "@/features/ops/api"
import { formatOpsDate } from "@/features/ops/ops-rows"
import { formatCell } from "@/lib/format-record"

const PLAN_OPTIONS = [
  { value: "all", label: "dashboard:ops.filterAll" },
  { value: "any", label: "dashboard:ops.planAny" },
  { value: "free", label: "dashboard:ops.planFree" },
  { value: "pro", label: "dashboard:ops.planPro" },
  { value: "premium", label: "dashboard:ops.planPremium" },
]

export default function OpsServersPage() {
  const { t } = useSiteI18n()
  const paging = useListPage()
  const [q, setQ] = useState("")
  const [plan, setPlan] = useState<string | null>("all")
  const [status, setStatus] = useState<string | null>("all")

  const apiPlan = plan && plan !== "all" ? plan : undefined
  const query = useQuery({
    queryKey: ["ops-servers", apiPlan, q, status, paging.page, paging.limit],
    queryFn: () =>
      listOpsServers(
        withPageParams(
          {
            plan: apiPlan,
            q: q.trim(),
            status: status && status !== "all" ? status : "",
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const page = useMemo(() => asPagedList(query.data, paging.limit), [query.data, paging.limit])
  const allRows = page.items
  const statusOptions = useMemo(() => {
    const facets = page.meta.facets
    const values = Array.isArray(facets?.statuses) ? facets.statuses.map(String) : []
    return [
      { value: "all", label: t("dashboard:ops.filterAll") },
      ...values.map((value) => ({ value, label: statusText(t, "generic", value) })),
    ]
  }, [page.meta.facets, t])
  const rows = allRows

  return (
    <OpsPageChrome
      title={t("dashboard:ops.serversTitle")}
      crumb={t("dashboard:ops.serversTitle")}
      description={t("dashboard:ops.serversDescription")}
    >
      <div className="page-grid page-grid--cards">
        <Panel variant="glass" tight>
          <Stat label={t("dashboard:ops.statEntitlements")} value={page.meta.total} size="sm" />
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
          setPlan("all")
          setStatus("all")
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
            value={plan}
            onValueChange={(value) => {
              setPlan(value)
              paging.setPage(1)
            }}
            placeholder={t("dashboard:ops.filterPlan")}
            options={PLAN_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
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
            options={statusOptions}
          />
        </FilterField>
      </FilterBar>

      <DataTable
        loading={query.isLoading}
        error={query.error ? t("dashboard:ops.listLoadFailed") : null}
        rows={rows}
        emptyTitle={t("dashboard:ops.noServers")}
        emptyDescription={t("dashboard:ops.listEmptyDescription")}
        rowKey={(row, i) => String(row.guild_id ?? row.id ?? i)}
        columns={[
          {
            key: "guild",
            header: t("dashboard:ops.colGuild"),
            cell: (row) => formatCell(row.guild_id),
          },
          {
            key: "plan",
            header: t("dashboard:ops.colPlan"),
            cell: (row) => {
              const plan = PLAN_OPTIONS.find((option) => option.value === row.plan)
              return plan ? t(plan.label) : formatCell(row.plan)
            },
          },
          {
            key: "status",
            header: t("dashboard:common.colStatus"),
            cell: (row) => <StatusChip status={String(row.status ?? "")} />,
          },
          {
            key: "payment",
            header: t("dashboard:ops.paymentsTitle"),
            cell: (row) => formatCell(row.payment_status),
          },
          {
            key: "ends",
            header: t("dashboard:ops.colEnds"),
            cell: (row) => <Text muted>{formatOpsDate(row.ends_at)}</Text>,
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
