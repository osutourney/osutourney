import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { editionPageMetadata } from "@/lib/site-seo"
import { BbxEditionPage, type BbxSearchParams } from "@/features/site-pages/bbx-edition-page"

type Params = {
  lng: string
  tournament_id: string
  edition_id: string
  match_id: string
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id, match_id } = await params
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(lng, "common.match"),
    pathSuffix: `/matches/${match_id}`,
    description: t(lng, "edition.matchDetailDescription"),
  })
}

export default async function PublicMatchDetailPage({
  params,
  searchParams,
}: {
  params: Promise<Params>
  searchParams: Promise<BbxSearchParams>
}) {
  const { lng, tournament_id, edition_id, match_id } = await params
  return (
    <BbxEditionPage
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      view="match_detail"
      searchParams={await searchParams}
      entityId={match_id}
    />
  )
}
