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
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { listOpsPayments } from "@/features/ops/api"
import { formatOpsDate, pickNested } from "@/features/ops/ops-rows"
import { formatCell } from "@/lib/format-record"

export default function OpsPaymentsPage() {
  const { t } = useSiteI18n()
  const paging = useListPage()
  const [q, setQ] = useState("")
  const [status, setStatus] = useState<string | null>("all")
  const query = useQuery({
    queryKey: ["ops-payments", paging.page, paging.limit, q, status],
    queryFn: () =>
      listOpsPayments(
        withPageParams(
          { q, status: status && status !== "all" ? status : "" },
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
      ...values.map((value) => ({ value, label: value })),
    ]
  }, [page.meta.facets, t])
  const filtered = allRows

  return (
    <OpsPageChrome
      title={t("dashboard:ops.paymentsTitle")}
      crumb={t("dashboard:ops.paymentsTitle")}
      description={t("dashboard:ops.paymentsDescription")}
    >
      <div className="page-grid page-grid--cards">
        <Panel variant="glass" tight>
          <Stat label={t("dashboard:ops.statBillingActions")} value={page.meta.total} size="sm" />
        </Panel>
        <Panel variant="glass" tight>
          <Stat
            label={t("dashboard:ops.showingCount", {
              shown: filtered.length,
              total: page.meta.total,
            })}
            value={filtered.length}
            size="sm"
          />
        </Panel>
      </div>

      <FilterBar
        onReset={() => {
          setQ("")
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
        rows={filtered}
        emptyTitle={t("dashboard:ops.noPayments")}
        emptyDescription={t("dashboard:ops.listEmptyDescription")}
        columns={[
          {
            key: "provider",
            header: t("dashboard:ops.colProvider"),
            cell: (row) => formatCell(row.provider),
          },
          {
            key: "type",
            header: t("dashboard:common.colType"),
            cell: (row) => formatCell(row.type),
          },
          {
            key: "status",
            header: t("dashboard:common.colStatus"),
            cell: (row) => <StatusChip status={String(row.status ?? "")} />,
          },
          {
            key: "amount",
            header: t("dashboard:ops.colAmount"),
            cell: (row) => {
              if (row.amount == null) return "—"
              return `${formatCell(row.amount)} ${formatCell(row.currency)}`.trim()
            },
          },
          {
            key: "guild",
            header: t("dashboard:ops.colGuild"),
            cell: (row) => formatCell(pickNested(row, "entitlement.guild_id")),
          },
          {
            key: "plan",
            header: t("dashboard:ops.colPlan"),
            cell: (row) => formatCell(pickNested(row, "entitlement.plan")),
          },
          {
            key: "when",
            header: t("dashboard:ops.colWhen"),
            cell: (row) => (
              <Text muted>
                {formatOpsDate(row.processedAt ?? row.createdAt ?? row.created_at)}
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
        shown={filtered.length}
        disabled={query.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />
    </OpsPageChrome>
  )
}
