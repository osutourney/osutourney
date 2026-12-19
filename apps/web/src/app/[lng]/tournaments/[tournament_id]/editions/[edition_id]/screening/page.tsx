import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { EditionScreeningClient } from "./screening-client"
import { SiteView } from "@/features/site-pages/site-view"
import { editionPageMetadata, fetchSiteEdition } from "@/lib/site-seo"

type Params = { lng: string; tournament_id: string; edition_id: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id } = await params
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(lng, "edition.myScreening"),
    pathSuffix: "/screening",
    description: t(lng, "edition.myScreeningDescription"),
  })
}

export default async function EditionScreeningPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const edition = await fetchSiteEdition(edition_id)

  const fallback = (
    <EditionScreeningClient
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      editionName={typeof edition?.name === "string" ? edition.name : ""}
    />
  )

  return (
    <SiteView scope={{ kind: "edition", id: edition_id }} viewKey="screening" fallback={fallback} />
  )
}
