import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { EditionMyTeamSchedulingClient } from "./scheduling-client"
import { editionPageMetadata, fetchSiteEdition, tournamentLanguage } from "@/lib/site-seo"

type Params = { lng: string; tournament_id: string; edition_id: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id } = await params
  const language = await tournamentLanguage(tournament_id, lng)
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(language.lng, "dashboard:nav.scheduling"),
    pathSuffix: "/my-team/scheduling",
    description: t(language.lng, "edition.myTeamSchedulingDescription"),
  })
}

export default async function EditionMyTeamSchedulingPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const initialEdition = await fetchSiteEdition(edition_id)

  return (
    <EditionMyTeamSchedulingClient
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      initialEdition={initialEdition}
    />
  )
}