"use client"

import { toEntityId } from "@/lib/public-id"
import {
  Button,
  FilterBar,
  FilterField,
  Input,
  Panel,
  Stat,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { DataTable } from "@/components/data-table"
import { OpsPageChrome } from "@/components/ops-page-chrome"
import { useNotify } from "@/components/notify/toast"
import { labelOf } from "@/components/resource-list"
import { ListPagination } from "@/components/list-pagination"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import {
  denyStagingAccess,
  grantStagingAccess,
  listStagingAccess,
} from "@/features/ops/api"
import { formatOpsDate } from "@/features/ops/ops-rows"
import { formatCell } from "@/lib/format-record"

export default function OpsStagingPage() {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [userId, setUserId] = useState("")
  const [userLabel, setUserLabel] = useState("")
  const [reason, setReason] = useState("")
  const [q, setQ] = useState("")
  const paging = useListPage()

  const list = useQuery({
    queryKey: ["ops-staging", paging.page, paging.limit, q],
    queryFn: () => listStagingAccess(withPageParams({ q }, paging.page, paging.limit)),
  })
  const page = useMemo(() => asPagedList(list.data, paging.limit), [list.data, paging.limit])
  const rows = page.items

  const grant = useMutation({
    mutationFn: () =>
      grantStagingAccess({
        user_id: toEntityId(userId),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      }),
    onSuccess: () => {
      notify.success(t("dashboard:ops.allowed"))
      setUserId("")
      setUserLabel("")
      setReason("")
      void qc.invalidateQueries({ queryKey: ["ops-staging"] })
    },
    onError: (e) => notify.error(e),
  })
  const deny = useMutation({
    mutationFn: (id: string) => denyStagingAccess({ user_id: toEntityId(id) }),
    onSuccess: () => {
      notify.success(t("dashboard:ops.denied"))
      void qc.invalidateQueries({ queryKey: ["ops-staging"] })
    },
    onError: (e) => notify.error(e),
  })

  return (
    <OpsPageChrome
      title={t("dashboard:ops.stagingTitle")}
      crumb={t("dashboard:ops.stagingTitle")}
      description={t("dashboard:ops.stagingDescription")}
      actions={
        <Toolbar>
          <CatalogSearch
            resource="users"
            placeholder={t("dashboard:ops.userPlaceholder")}
            valueLabel={userLabel}
            onSelect={(item) => {
              setUserId(item.id)
              setUserLabel(String(item.label ?? item.name ?? item.id))
            }}
          />
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("dashboard:common.colReason")}
          />
          <Button
            disabled={!userId.trim()}
            loading={grant.isPending}
            onClick={() => grant.mutate()}
          >
            {t("dashboard:ops.allow")}
          </Button>
        </Toolbar>
      }
    >
      <div className="page-grid page-grid--cards">
        <Panel variant="glass" tight>
          <Stat label={t("dashboard:ops.stagingTitle")} value={page.meta.total} size="sm" />
        </Panel>
      </div>

      <FilterBar
        onReset={() => {
          setQ("")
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
      </FilterBar>

      <DataTable
        loading={list.isLoading}
        error={list.error ? t("dashboard:ops.listLoadFailed") : null}
        rows={rows}
        emptyTitle={t("dashboard:ops.emptyGrants")}
        emptyDescription={t("dashboard:ops.emptyGrantsHint")}
        columns={[
          {
            key: "user",
            header: t("dashboard:ops.colUsername"),
            cell: (row) =>
              formatCell(row.user_id ?? row.discord_id ?? labelOf(row)),
          },
          {
            key: "reason",
            header: t("dashboard:common.colReason"),
            cell: (row) => formatCell(row.reason),
          },
          {
            key: "granted_by",
            header: t("dashboard:common.colActor"),
            cell: (row) => formatCell(row.granted_by),
          },
          {
            key: "when",
            header: t("dashboard:ops.colWhen"),
            cell: (row) => formatOpsDate(row.createdAt ?? row.created_at),
          },
        ]}
        actions={(row) => (
          <Button
            size="sm"
            variant="destructive"
            loading={deny.isPending}
            onClick={() => deny.mutate(String(row.user_id ?? row.id))}
          >
            {t("dashboard:ops.deny")}
          </Button>
        )}
      />
      <ListPagination
        page={page.meta.page}
        limit={page.meta.limit}
        total={page.meta.total}
        pages={page.meta.pages}
        shown={rows.length}
        disabled={list.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />
    </OpsPageChrome>
  )
}
