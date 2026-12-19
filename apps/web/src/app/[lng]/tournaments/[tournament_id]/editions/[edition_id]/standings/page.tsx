import type { Metadata } from "next"
import { Suspense } from "react"
import { t } from "@osutourney/i18n"
import { RouteLoading } from "@/components/feedback/route-loading"
import { SiteView } from "@/features/site-pages/site-view"
import { editionPageMetadata, fetchSiteEdition } from "@/lib/site-seo"
import { EditionStandingsClient } from "./standings-client"

type Params = { lng: string; tournament_id: string; edition_id: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id } = await params
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(lng, "edition.standings"),
    pathSuffix: "/standings",
    description: t(lng, "edition.standingsDescription"),
  })
}

export default async function EditionStandingsPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { edition_id } = await params
  const initialEdition = await fetchSiteEdition(edition_id)
  const fallback = (
    <Suspense fallback={<RouteLoading />}>
      <EditionStandingsClient initialEdition={initialEdition} />
    </Suspense>
  )

  return (
    <SiteView scope={{ kind: "edition", id: edition_id }} viewKey="standings" fallback={fallback} />
  )
}
