"use client"

import {
  Button,
  FilterBar,
  FilterField,
  Input,
  Panel,
  Stat,
  Toolbar,
} from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo, useState } from "react"
import { DataTable } from "@/components/data-table"
import { EntitySelect } from "@/components/entity-select"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { StatusChip } from "@/components/status-chip"
import { useAuth } from "@/features/auth/auth-provider"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { ListPagination } from "@/components/list-pagination"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { approveOpsRequest, listOpsRequests, rejectOpsRequest } from "@/features/ops/api"
import { formatOpsDate } from "@/features/ops/ops-rows"
import { formatCell } from "@/lib/format-record"

export default function OpsRequestsPage() {
  const { lng, t } = useSiteI18n()
  const { user } = useAuth()
  const notify = useNotify()
  const qc = useQueryClient()
  const paging = useListPage()
  const [q, setQ] = useState("")
  const [status, setStatus] = useState<string | null>("pending")
  const [typeFilter, setTypeFilter] = useState<string | null>("all")

  const query = useQuery({
    queryKey: ["ops-requests", paging.page, paging.limit, q, status, typeFilter],
    queryFn: () =>
      listOpsRequests(
        withPageParams(
          {
            q,
            status: status && status !== "all" ? status : "all",
            type: typeFilter && typeFilter !== "all" ? typeFilter : "",
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const page = useMemo(() => asPagedList(query.data, paging.limit), [query.data, paging.limit])
  const allRows = page.items
  const statusOptions = useMemo(() => {
    const facets = page.meta.facets as { statuses?: unknown } | undefined
    const values = Array.isArray(facets?.statuses) ? facets.statuses.map(String) : []
    return [
      { value: "all", label: t("dashboard:ops.filterAll") },
      ...values.map((value) => ({ value, label: value })),
    ]
  }, [page.meta.facets, t])
  const typeOptions = useMemo(() => {
    const facets = page.meta.facets as { types?: unknown } | undefined
    const values = Array.isArray(facets?.types) ? facets.types.map(String) : []
    return [
      { value: "all", label: t("dashboard:ops.filterAll") },
      ...values.map((value) => ({ value, label: value })),
    ]
  }, [page.meta.facets, t])
  const rows = allRows
  const pendingCount = Number(page.meta.pending ?? 0)

  return (
    <OpsPageChrome
      title={t("dashboard:ops.requestsTitle")}
      crumb={t("dashboard:ops.requestsTitle")}
      description={t("dashboard:ops.requestsDescription")}
    >
      <div className="page-grid page-grid--cards">
        <Panel variant="glass" tight>
          <Stat label={t("dashboard:ops.statOpenRequests")} value={pendingCount} size="sm" />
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
          setStatus("pending")
          setTypeFilter("all")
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
        <FilterField>
          <EntitySelect
            value={typeFilter}
            onValueChange={(value) => {
              setTypeFilter(value)
              paging.setPage(1)
            }}
            placeholder={t("dashboard:ops.filterType")}
            options={typeOptions}
          />
        </FilterField>
      </FilterBar>

      <DataTable
        loading={query.isLoading}
        error={query.error ? t("dashboard:ops.listLoadFailed") : null}
        rows={rows}
        emptyTitle={t("dashboard:ops.noRequests")}
        columns={[
          {
            key: "name",
            header: t("dashboard:ops.colRequest"),
            cell: (row) => (
              <Button
                variant="link"
                size="sm"
                render={<Link href={`/${lng}/ops/requests/${row.id}`} />}
              >
                {labelOf(row, String(row.type ?? row.id ?? "—"))}
              </Button>
            ),
          },
          {
            key: "type",
            header: t("dashboard:common.colType"),
            cell: (row) => formatCell(row.type ?? row.kind),
          },
          {
            key: "status",
            header: t("dashboard:common.colStatus"),
            cell: (row) => <StatusChip status={String(row.status ?? "")} />,
          },
          {
            key: "user",
            header: t("dashboard:ops.colUsername"),
            cell: (row) => formatCell(row.user_id),
          },
          {
            key: "when",
            header: t("dashboard:ops.colWhen"),
            cell: (row) => formatOpsDate(row.createdAt ?? row.created_at),
          },
        ]}
        actions={(row) => {
          const isPending = String(row.status ?? "") === "pending"
          if (!isPending) return null
          return (
            <Toolbar>
              <Button
                size="sm"
                disabled={!user?.id}
                onClick={() =>
                  void approveOpsRequest(String(row.id), {
                    reviewed_by: user!.id,
                  })
                    .then(() => {
                      notify.success(t("dashboard:ops.approve"))
                      void qc.invalidateQueries({ queryKey: ["ops-requests"] })
                    })
                    .catch((e) => notify.error(e))
                }
              >
                {t("dashboard:ops.approve")}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={!user?.id}
                onClick={() =>
                  void rejectOpsRequest(String(row.id), {
                    reviewed_by: user!.id,
                  })
                    .then(() => {
                      notify.success(t("dashboard:ops.reject"))
                      void qc.invalidateQueries({ queryKey: ["ops-requests"] })
                    })
                    .catch((e) => notify.error(e))
                }
              >
                {t("dashboard:ops.reject")}
              </Button>
            </Toolbar>
          )
        }}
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
