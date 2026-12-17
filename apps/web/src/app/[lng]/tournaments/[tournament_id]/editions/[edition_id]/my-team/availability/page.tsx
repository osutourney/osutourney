import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { EditionMyTeamAvailabilityClient } from "./availability-client"
import { editionPageMetadata, fetchSiteEdition } from "@/lib/site-seo"

type Params = { lng: string; tournament_id: string; edition_id: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id } = await params
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(lng, "nav.availability"),
    pathSuffix: "/my-team/availability",
    description: t(lng, "edition.myTeamAvailabilityDescription"),
  })
}

export default async function EditionMyTeamAvailabilityPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const initialEdition = await fetchSiteEdition(edition_id)

  return (
    <EditionMyTeamAvailabilityClient
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      initialEdition={initialEdition}
    />
  )
}