"use client"

import type { AuditLogView } from '@osutourney/contracts/read-views';
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { AuditLogList, type AuditLogRow } from "@/components/audit-log-list"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo } from "react"
import { getAuditLogs } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { normalizeOpsRows } from "@/features/ops/ops-rows"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"

const FILTER_KEYS = ["q", "action", "resource", "from", "to"] as const

export default function AuditPage() {
  const { edition_id } = useParams<{ edition_id: string }>()
  const { t, lng } = useSiteI18n()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()

  const logs = useQuery({
    queryKey: ["audit", edition_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      getAuditLogs(
        edition_id,
        withPageParams(
          {
            q: filters.values.q,
            action: filters.values.action,
            resource: filters.values.resource,
            from: filters.values.from,
            to: filters.values.to,
          },
          paging.page,
          paging.limit,
        ),
      ),
  })

  const page = useMemo(() => asPagedList<AuditLogView>(logs.data, paging.limit), [logs.data, paging.limit])
  const rows = useMemo(() => normalizeOpsRows(logs.data) as AuditLogRow[], [logs.data])
  const facets = page.meta.facets
  const actionOptions = Array.isArray(facets?.actions)
    ? facets.actions.map((value) => ({ value: String(value), label: String(value) }))
    : []
  const resourceOptions = Array.isArray(facets?.resources)
    ? facets.resources.map((value) => ({ value: String(value), label: String(value) }))
    : []

  return (
    <EditionPageChrome
      title={t("dashboard:audit.title")}
      crumb={t("dashboard:audit.title")}
      description={t("dashboard:audit.hint", { count: page.meta.total })}
    >
      <AuditLogList
        rows={rows}
        loading={logs.isLoading}
        error={logs.error ? String(logs.error) : null}
        emptyTitle={t("dashboard:audit.empty")}
        locale={lng}
        total={page.meta.total}
        page={page.meta.page}
        pages={page.meta.pages}
        limit={page.meta.limit}
        query={filters.values.q}
        action={filters.values.action}
        resource={filters.values.resource}
        from={filters.values.from}
        to={filters.values.to}
        actionOptions={actionOptions}
        resourceOptions={resourceOptions}
        onQueryChange={(q) => filters.set({ q })}
        onActionChange={(action) => filters.set({ action })}
        onResourceChange={(resource) => filters.set({ resource })}
        onFromChange={(from) => filters.set({ from })}
        onToChange={(to) => filters.set({ to })}
        onClear={filters.clear}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
        fetching={logs.isFetching}
      />
    </EditionPageChrome>
  )
}
