import type { MappoolDetailView } from '@osutourney/contracts/entity-views';
import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { editionPageMetadata, tournamentLanguage } from "@/lib/site-seo"
import { MappoolReviews } from "@/features/community/feedback-sections"
import { serverApiGet } from "@/lib/server-api"
import { BbxEditionPage, type BbxSearchParams } from "@/features/site-pages/bbx-edition-page"

type Params = { lng: string; tournament_id: string; edition_id: string; mappool_id: string }

async function fetchPool(mappoolId: string) {
  return serverApiGet<MappoolDetailView>(`/site/mappools/${mappoolId}`, {
    revalidate: 30,
  }).catch(() => null)
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id, mappool_id } = await params
  const language = await tournamentLanguage(tournament_id, lng)
  const pool = await fetchPool(mappool_id)
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: String(pool?.name ?? t(language.lng, "dashboard:nav.mappools")),
    pathSuffix: `/mappools/${mappool_id}`,
    description: t(language.lng, "dashboard:nav.mappools"),
  })
}

export default async function EditionMappoolDetailPage({
  params,
  searchParams,
}: {
  params: Promise<Params>
  searchParams: Promise<BbxSearchParams>
}) {
  const { lng, tournament_id, edition_id, mappool_id } = await params
  return (
    <>
      <BbxEditionPage
        lng={lng}
        tournamentId={tournament_id}
        editionId={edition_id}
        view="mappool_detail"
        searchParams={await searchParams}
        entityId={mappool_id}
      />
      <MappoolReviews tournamentId={tournament_id} mappoolId={mappool_id} />
    </>
  )
}
