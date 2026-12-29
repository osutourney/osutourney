import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { editionPageMetadata, tournamentLanguage } from "@/lib/site-seo"
import { FollowButton } from "@/features/community/follow-button"
import "@/features/community/thread.css"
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
  const language = await tournamentLanguage(tournament_id, lng)
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(language.lng, "common.match"),
    pathSuffix: `/matches/${match_id}`,
    description: t(language.lng, "edition.matchDetailDescription"),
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
    <>
      <div className="follow-bar">
        <FollowButton type="match" id={Number(match_id)} />
      </div>
      <BbxEditionPage
        lng={lng}
        tournamentId={tournament_id}
        editionId={edition_id}
        view="match_detail"
        searchParams={await searchParams}
        entityId={match_id}
      />
    </>
  )
}
