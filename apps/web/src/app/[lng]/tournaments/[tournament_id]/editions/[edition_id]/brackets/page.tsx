import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { PublicBracketsClient } from "./brackets-client"
import { SiteView } from "@/features/site-pages/site-view"
import { editionPageMetadata, fetchSiteEdition } from "@/lib/site-seo"
import { serverApiGet } from "@/lib/server-api"

type Params = { lng: string; tournament_id: string; edition_id: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id } = await params
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(lng, "edition.brackets"),
    pathSuffix: "/brackets",
    description: t(lng, "edition.bracketsDescription"),
  })
}

export default async function PublicBracketsPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const [initialEdition, initialRounds] = await Promise.all([
    fetchSiteEdition(edition_id),
    serverApiGet<unknown[]>(`/site/competition/editions/${edition_id}/rounds`, {
      revalidate: 30,
    }).catch(() => [] as unknown[]),
  ])

  const fallback = (
    <PublicBracketsClient
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      initialEdition={initialEdition}
      initialRounds={initialRounds}
    />
  )

  return (
    <SiteView scope={{ kind: "edition", id: edition_id }} viewKey="brackets" fallback={fallback} />
  )
}
