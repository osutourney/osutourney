"use client"

import { IconMap2, IconMusic, IconStar, IconArrowsHorizontal, IconUsers } from "@tabler/icons-react"
import { RatingSummary } from "@/features/community/stars"
import {
  Button,
  EmptyState,
  LoadingState,
  Stack,
  EntityCard,
} from "@osutourney/ui"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import Link from "next/link"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { formatStarRange } from "@/lib/star-summary"
import { isPoolPublished, poolCoverUrl, poolMappackUrl } from "@/features/mappool/beatmap-card"
import { EditionSlotColorsPanel } from "@/features/mappool/edition-slot-colors-panel"
import { MappoolFormDialog } from "@/features/mappool/mappool-form-dialog"
import { poolersFromApi } from "@/features/mappool/poolers"
import { SlotTallyChips } from "@/features/mappool/slot-counts"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { isRating } from "@/features/mappool/mappools-model"
import type { MappoolsPageModel } from "@/features/mappool/use-mappools-page"

export function MappoolsView({ model }: { model: MappoolsPageModel }) {
  const {
    t,
    edition_id,
    mappoolBase,
    canModify,
    createOpen,
    setCreateOpen,
    filters,
    paging,
    query,
    edition,
    licensed,
    page,
    all,
    summaryByPool,
    rows,
    slotColors,
    refresh,
  } = model

  return (
    <>
    <EditionPageChrome
      title={t("dashboard:mappools.title")}
      description={t("dashboard:mappools.description")}
      crumb={t("dashboard:mappools.title")}
      actions={
        canModify ? (
          <Button onClick={() => setCreateOpen(true)}>
            {t("dashboard:mappools.createMappool")}
          </Button>
        ) : undefined
      }
    >
      <Stack spacing="loose">
        {canModify ? <EditionSlotColorsPanel editionId={edition_id} settings={edition.data?.settings} /> : null}

        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:mappools.searchPools")}
          activeCount={filters.activeCount}
          onClear={filters.clear}
        >
          <FilterSelect
            label={t("dashboard:mappools.filterVisibility")}
            value={filters.values.visibility}
            onChange={(visibility) => filters.set({ visibility })}
            options={[
              { value: "published", label: t("dashboard:common.published") },
              { value: "draft", label: t("dashboard:mappools.draft") },
            ]}
          />
        </ListFilters>
        {page.meta.total > 0 ? <ListCount shown={rows.length} total={page.meta.total} /> : null}

        {query.isLoading ? (
          <LoadingState />
        ) : query.isError ? (
          <EmptyState title={t("dashboard:list.loadFailed")}>
            <Button variant="outline" onClick={() => query.refetch()}>
              {t("dashboard:list.retry")}
            </Button>
          </EmptyState>
        ) : all.length === 0 ? (
          <EmptyState title={t("dashboard:mappools.empty")}>
            {canModify ? (
              <Button onClick={() => setCreateOpen(true)}>{t("dashboard:mappools.createMappool")}</Button>
            ) : null}
          </EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState title={t("dashboard:list.emptyFiltered")}>
            <Button variant="outline" onClick={filters.clear}>
              {t("dashboard:list.clearFilters")}
            </Button>
          </EmptyState>
        ) : (
          <div className="entity-card-grid">
            {rows.map((row) => {
              const cover = poolCoverUrl(row)
              const hasMappack = Boolean(poolMappackUrl(row))
              const published = isPoolPublished(row)
              return (
                <EntityCard
                  key={String(row.id)}
                  accent="rose"
                  className="pool-card"
                  cover={cover || null}
                  media={<IconMap2 aria-hidden />}
                  kicker={hasMappack ? t("dashboard:mappools.mappack") : null}
                  title={
                    <Link
                      href={`${mappoolBase}/${row.id}`}
                      className="pool-card__link"
                      aria-label={`${t("dashboard:mappools.viewDetails")}: ${labelOf(row)}`}
                    >
                      {labelOf(row)}
                    </Link>
                  }
                  subtitle={isRating(row.rating) && row.rating.average != null ? <RatingSummary rating={row.rating} /> : null}
                  status={
                    <StatusChip
                      status={published ? "published" : "draft"}
                      label={published ? t("dashboard:common.published") : t("dashboard:mappools.draft")}
                    />
                  }
                  stats={[
                    { label: t("dashboard:rounds.beatmaps"), icon: <IconMusic aria-hidden />, accent: "violet", value: row.beatmapCount != null ? String(row.beatmapCount) : "—" },
                    { label: t("dashboard:rows.average"), icon: <IconStar aria-hidden />, accent: "amber", value: summaryByPool.get(String(row.id))?.average?.toFixed(2) ?? "—" },
                    { label: t("dashboard:rows.range"), icon: <IconArrowsHorizontal aria-hidden />, accent: "sky", wide: true, value: formatStarRange(summaryByPool.get(String(row.id))) },
                    ...(poolersFromApi(row.poolers).length > 0
                      ? [{ label: t("dashboard:mappools.poolers"), icon: <IconUsers aria-hidden />, accent: "teal" as const, wide: true, value: poolersFromApi(row.poolers).map((pooler) => pooler.name).join(", ") }]
                      : []),
                  ]}
                  chips={
                    Array.isArray(row.slotTallies) && row.slotTallies.length > 0 ? (
                      <SlotTallyChips
                        tallies={row.slotTallies as Array<{ prefix: string; count: number }>}
                        slotColors={slotColors}
                      />
                    ) : null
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
          shown={rows.length}
          disabled={query.isFetching}
          onPageChange={paging.setPage}
          onLimitChange={paging.setLimit}
        />
      </Stack>

      <MappoolFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        editionId={edition_id}
        mappool={null}
        defaultName={`Pool ${page.meta.total + 1}`}
        licensed={licensed}
        onSaved={refresh}
      />
    </EditionPageChrome>
    </>
  )
}
