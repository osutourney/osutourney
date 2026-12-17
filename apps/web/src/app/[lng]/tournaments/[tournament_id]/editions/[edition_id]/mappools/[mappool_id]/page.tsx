import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { t } from "@osutourney/i18n"
import { PortalMappoolDetailClient } from "./mappool-detail-client"
import { PortalSystemPage } from "@/features/portal-editor/portal-module-registry"
import { editionPageMetadata, fetchSiteEdition } from "@/lib/site-seo"
import { serverApiGet } from "@/lib/server-api"

type Params = { lng: string; tournament_id: string; edition_id: string; mappool_id: string }

async function fetchPool(mappoolId: string) {
  return serverApiGet<Record<string, unknown>>(`/site/mappools/${mappoolId}`, {
    revalidate: 30,
  }).catch(() => null)
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id, mappool_id } = await params
  const pool = await fetchPool(mappool_id)
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: String(pool?.name ?? t(lng, "dashboard:nav.mappools")),
    pathSuffix: `/mappools/${mappool_id}`,
    description: t(lng, "dashboard:nav.mappools"),
  })
}

export default async function EditionMappoolDetailPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id, mappool_id } = await params
  const [initialEdition, initialPool, initialBeatmaps] = await Promise.all([
    fetchSiteEdition(edition_id),
    fetchPool(mappool_id),
    serverApiGet<unknown>(`/site/mappools/${mappool_id}/beatmaps?page=1&limit=20`, {
      revalidate: 30,
    }).catch(() => null),
  ])
  if (!initialPool) notFound()

  const fallback = (
    <PortalMappoolDetailClient
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      mappoolId={mappool_id}
      initialEdition={initialEdition}
      initialPool={initialPool}
      initialBeatmaps={initialBeatmaps}
    />
  )

  return (
    <PortalSystemPage
      portal={initialEdition?.portal}
      systemKey="mappool_detail"
      moduleProps={{
        lng,
        tournamentId: tournament_id,
        editionId: edition_id,
        initialEdition,
        entityId: mappool_id,
        initialEntity: initialPool,
        initialBeatmaps,
      }}
      fallback={fallback}
    />
  )
}
