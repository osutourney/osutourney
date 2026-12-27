import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { editionPageMetadata, tournamentLanguage } from "@/lib/site-seo"
import { BbxEditionPage, type BbxSearchParams } from "@/features/site-pages/bbx-edition-page"

type Params = { lng: string; tournament_id: string; edition_id: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id } = await params
  const language = await tournamentLanguage(tournament_id, lng)
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(language.lng, "edition.myScreening"),
    pathSuffix: "/screening",
    description: t(language.lng, "edition.myScreeningDescription"),
  })
}

export default async function EditionScreeningPage({
  params,
  searchParams,
}: {
  params: Promise<Params>
  searchParams: Promise<BbxSearchParams>
}) {
  const { lng, tournament_id, edition_id } = await params
  return (
    <BbxEditionPage
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      view="screening"
      searchParams={await searchParams}
    />
  )
}
