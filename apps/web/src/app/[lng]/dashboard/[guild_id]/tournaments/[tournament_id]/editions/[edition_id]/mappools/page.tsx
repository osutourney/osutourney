"use client"

import type { Rating } from '@osutourney/contracts/community';
import { RatingSummary } from "@/features/community/stars"

import type { MappoolListItemView } from '@osutourney/contracts/entity-views';
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { Button, EmptyState, LoadingState, Stack } from "@osutourney/ui"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { getStarSummaries } from "@/features/dashboard/api"
import { formatStarRange } from "@/features/dashboard/star-summary"
import { useUrlFilters } from "@/lib/use-url-filters"
import { listMappools } from "@/features/mappool/api"
import {
  isPoolPublished,
  poolCoverUrl,
  poolMappackUrl,
} from "@/features/mappool/beatmap-card"
import { EditionSlotColorsPanel } from "@/features/mappool/edition-slot-colors-panel"
import { MappoolFormDialog } from "@/features/mappool/mappool-form-dialog"
import { poolersFromApi } from "@/features/mappool/poolers"
import { SlotTallyChips } from "@/features/mappool/slot-counts"
import { useNotify } from "@/components/notify/toast"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { getGuildBilling } from "@/features/billing/api"
import { DonorFeatureGateProvider } from "@/features/billing/donor-feature-gate"
import { getEdition } from "@/features/dashboard/api"
import { useEditionCan } from "@/features/dashboard/use-edition-access"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"


const FILTER_KEYS = ["q", "visibility"] as const

const isRating = (value: unknown): value is Rating => typeof value === "object" && value !== null

export default function MappoolsPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  const mappoolBase = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/mappools`
  const notify = useNotify()
  const qc = useQueryClient()
  useEditionRealtime(edition_id, ["mappools", "mappool"], ["mappool", "beatmap"])

  const canModify = useEditionCan(edition_id, ["modifyMappools"])
  const [createOpen, setCreateOpen] = useState(false)
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()

  const query = useQuery({
    queryKey: ["mappools", edition_id, paging.page, paging.limit, filters.values],
    queryFn: () =>
      listMappools(
        edition_id,
        withPageParams(
          { q: filters.values.q, visibility: filters.values.visibility },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const edition = useQuery({
    queryKey: ["dash-edition", edition_id],
    queryFn: () => getEdition(edition_id),
  })
  const billing = useQuery({
    queryKey: ["guild-billing", guild_id],
    queryFn: () => getGuildBilling(guild_id),
  })
  const donorActive = Boolean(billing.data?.donorActive ?? billing.data?.pro)

  useEffect(() => {
    if (query.isError) notify.error(query.error)
  }, [query.isError, query.error, notify])

  const summaries = useQuery({
    queryKey: ["star-summaries", edition_id],
    queryFn: () => getStarSummaries(edition_id),
  })

  const page = useMemo(() => asPagedList<MappoolListItemView>(query.data, paging.limit), [query.data, paging.limit])
  const all = page.items
  const summaryByPool = useMemo(
    () => new Map((summaries.data?.mappools ?? []).map((item) => [String(item.mappool_id), item])),
    [summaries.data],
  )
  const rows = all
  const slotColors = useMemo(
    () => resolveSlotColors(readEditionSettings(edition.data?.settings)),
    [edition.data?.settings],
  )

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["mappools", edition_id] })
  }

  return (
    <DonorFeatureGateProvider donorActive={donorActive} guildId={guild_id}>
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
        <EditionSlotColorsPanel
          editionId={edition_id}
          settings={edition.data?.settings}
          disabled={!canModify}
        />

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
          <div className="mappool-card-grid">
            {rows.map((row) => {
              const cover = poolCoverUrl(row)
              const hasMappack = Boolean(poolMappackUrl(row))
              const published = isPoolPublished(row)
              return (
                <Link
                  key={String(row.id)}
                  href={`${mappoolBase}/${row.id}`}
                  className="mappool-card mappool-card--interactive"
                  aria-label={`${t("dashboard:mappools.viewDetails")}: ${labelOf(row)}`}
                >
                  <span
                    className="mappool-card__banner"
                    style={cover ? { backgroundImage: `url(${cover})` } : undefined}
                  />
                  <span className="mappool-card__body">
                    <Stack as="span" row between full spacing="tight" className="mappool-card__head">
                      <span className="mappool-card__title">
                        <span className="mappool-card__name">{labelOf(row)}</span>
                        <span className="mappool-card__sub">
                          {row.beatmapCount != null
                            ? `${String(row.beatmapCount)} ${t("dashboard:mappools.mapsSuffix")}`
                            : String(row.status ?? "draft")}
                        </span>
                      </span>
                      <StatusChip
                        status={published ? "published" : "draft"}
                        label={
                          published
                            ? t("dashboard:common.published")
                            : t("dashboard:mappools.draft")
                        }
                      />
                    </Stack>
                    {isRating(row.rating) && row.rating.average != null ? (
                      <RatingSummary rating={row.rating} />
                    ) : null}
                    <span className="mappool-card__meta">
                      <span>
                        {t("dashboard:rows.average")}: {summaryByPool.get(String(row.id))?.average?.toFixed(2) ?? "—"}
                      </span>
                      <span>
                        {t("dashboard:rows.range")}: {formatStarRange(summaryByPool.get(String(row.id)))}
                      </span>
                      {hasMappack ? <span>{t("dashboard:mappools.mappack")}</span> : null}
                    </span>
                    {Array.isArray(row.slotTallies) && row.slotTallies.length > 0 ? (
                      <span className="mappool-card__slots">
                        <SlotTallyChips
                          tallies={row.slotTallies as Array<{ prefix: string; count: number }>}
                          slotColors={slotColors}
                        />
                      </span>
                    ) : null}
                    {poolersFromApi(row.poolers).length > 0 ? (
                      <span className="mappool-card__meta">
                        <span>
                          {t("dashboard:mappools.poolers")}:{" "}
                          {poolersFromApi(row.poolers).map((pooler) => pooler.name).join(", ")}
                        </span>
                      </span>
                    ) : null}
                  </span>
                </Link>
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
        donorActive={donorActive}
        onSaved={refresh}
      />
    </EditionPageChrome>
    </DonorFeatureGateProvider>
  )
}
