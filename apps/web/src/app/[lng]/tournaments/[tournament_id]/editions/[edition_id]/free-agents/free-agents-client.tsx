"use client"

import { EmptyState, LoadingState, PageHeader, Stack } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"
import { ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { ListRow } from "@/components/list-row"
import { labelOf } from "@/components/resource-list"
import { getEditionFreeAgents } from "@/features/site/api"
import { playerAvatar, playerCountry, playerName } from "@/features/site/portal-data"
import { PortalAvatar } from "@/features/site/portal-team-mark"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"
import "@/components/list-row.css"

export function FreeAgentsClient({
  editionId,
  initialItems,
}: {
  editionId: string
  initialItems?: unknown
}) {
  const { t } = useSiteI18n()
  const filters = useUrlFilters(["q"] as const, { searchKey: "q" })
  const paging = useListPage()
  const useInitial =
    paging.page === 1 && paging.limit === 20 && !filters.values.q && initialItems != null
  const query = useQuery({
    queryKey: ["free-agents", editionId, paging.page, paging.limit, filters.values.q],
    queryFn: () =>
      getEditionFreeAgents(
        editionId,
        withPageParams({ q: filters.values.q }, paging.page, paging.limit),
      ),
    initialData: useInitial ? initialItems : undefined,
  })
  const page = useMemo(() => asPagedList<Record<string, unknown>>(query.data, paging.limit), [query.data, paging.limit])
  const items = page.items

  return (
    <Stack spacing="loose">
      <PageHeader
        title={t("edition.freeAgents")}
        description={t("edition.freeAgentsDescription")}
      />
      <ListFilters
        search={filters.values.q}
        onSearchChange={(q) => filters.set({ q })}
        searchPlaceholder={t("common.search")}
        activeCount={filters.activeCount}
        onClear={filters.clear}
      />
      {page.meta.total > 0 ? <ListCount shown={items.length} total={page.meta.total} /> : null}
      {query.isLoading && !query.data ? <LoadingState>{t("common.loading")}</LoadingState> : null}
      {!query.isLoading && items.length === 0 ? (
        <EmptyState title={t("edition.freeAgentsEmpty")} />
      ) : (
        <div className="list-stack">
          {items.map((row) => {
            const name = playerName(row) || labelOf(row)
            const country = playerCountry(row) ?? (row.country != null ? String(row.country) : null)
            const rank = row.rank != null ? `#${String(row.rank)}` : null
            return (
              <ListRow
                key={String(row.id ?? name)}
                lead={<PortalAvatar name={name} src={playerAvatar(row)} size="sm" />}
                title={name}
                caption={rank ?? undefined}
                meta={
                  country ? <span className="list-row__meta-item">{country}</span> : undefined
                }
              />
            )
          })}
        </div>
      )}
      <ListPagination
        page={page.meta.page}
        limit={page.meta.limit}
        total={page.meta.total}
        pages={page.meta.pages}
        shown={items.length}
        disabled={query.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />
    </Stack>
  )
}
