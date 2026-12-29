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
  team_id: string
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id } = await params
  const language = await tournamentLanguage(tournament_id, lng)
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(language.lng, "edition.teams"),
    pathSuffix: "/teams",
    description: t(language.lng, "edition.teams"),
  })
}

export default async function EditionTeamDetailPage({
  params,
  searchParams,
}: {
  params: Promise<Params>
  searchParams: Promise<BbxSearchParams>
}) {
  const { lng, tournament_id, edition_id, team_id } = await params
  return (
    <>
      <div className="follow-bar">
        <FollowButton type="team" id={Number(team_id)} />
      </div>
      <BbxEditionPage
        lng={lng}
        tournamentId={tournament_id}
        editionId={edition_id}
        view="team_detail"
        searchParams={await searchParams}
        entityId={team_id}
      />
    </>
  )
}
