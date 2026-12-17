"use client"

import { Button, LoadingState, PageHeader, Stack } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { ListPagination } from "@/components/list-pagination"
import { labelOf } from "@/components/resource-list"
import { useListPage } from "@/lib/use-list-page"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { poolCoverUrl } from "@/features/mappool/beatmap-card"
import {
  PortalBeatmapGrid,
  PortalMappoolMeta,
  useSiteMappoolBeatmaps,
} from "@/features/mappool/portal-mappool"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { getSiteEdition, getSiteMappool } from "@/features/site/api"
import "@/components/shells/portal-modules.css"
import "@/features/site/portal-cards.css"

export function PortalMappoolDetailClient({
  lng,
  tournamentId,
  editionId,
  mappoolId,
  initialEdition,
  initialPool,
  initialBeatmaps,
}: {
  lng: string
  tournamentId: string
  editionId: string
  mappoolId: string
  initialEdition?: Record<string, unknown> | null
  initialPool?: Record<string, unknown> | null
  initialBeatmaps?: unknown
}) {
  const { t } = useSiteI18n(lng)
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  const edition = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
    initialData: initialEdition ?? undefined,
  })
  const pool = useQuery({
    queryKey: ["site-mappool", mappoolId],
    queryFn: () => getSiteMappool(mappoolId),
    initialData: initialPool ?? undefined,
  })
  const paging = useListPage()
  const { query, beatmaps, page } = useSiteMappoolBeatmaps(
    mappoolId,
    initialBeatmaps,
    paging.page,
    paging.limit,
  )
  const slotColors = resolveSlotColors(readEditionSettings(edition.data?.settings))

  if (pool.isLoading && !pool.data) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  const poolRow = (pool.data ?? {}) as Record<string, unknown>
  const cover = poolCoverUrl({ ...poolRow, beatmaps })

  return (
    <Stack spacing="loose">
      <PageHeader
        title={labelOf(poolRow)}
        description={String(edition.data?.name ?? "")}
        actions={
          <Button size="sm" variant="outline" render={<Link href={`${base}/mappools`} />}>
            {t("dashboard:mappools.backToList")}
          </Button>
        }
      />
      {cover ? <img className="portal-mappool__banner" src={cover} alt="" loading="lazy" /> : null}
      <PortalMappoolMeta
        pool={poolRow}
        beatmaps={beatmaps}
        loaded={query.isSuccess}
        total={page.meta.total}
        mappoolId={mappoolId}
        lng={lng}
        slotColors={slotColors}
      />
      {query.isLoading && !query.data ? (
        <LoadingState>{t("common.loading")}</LoadingState>
      ) : (
        <PortalBeatmapGrid beatmaps={beatmaps} slotColors={slotColors} lng={lng} />
      )}
      <ListPagination
        page={page.meta.page}
        limit={page.meta.limit}
        total={page.meta.total}
        pages={page.meta.pages}
        shown={beatmaps.length}
        disabled={query.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />
    </Stack>
  )
}
