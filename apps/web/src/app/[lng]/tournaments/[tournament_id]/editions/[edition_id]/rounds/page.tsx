import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { PortalRoundsClient } from "./rounds-client"
import { PortalSystemPage } from "@/features/portal-editor/portal-module-registry"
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
    titleSuffix: t(lng, "edition.rounds"),
    pathSuffix: "/rounds",
    description: t(lng, "edition.roundsDescription"),
  })
}

export default async function EditionRoundsPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const [initialEdition, initialRounds, initialMappools] = await Promise.all([
    fetchSiteEdition(edition_id),
    serverApiGet<unknown>(`/site/competition/editions/${edition_id}/rounds?page=1&limit=20`, {
      revalidate: 30,
    }).catch(() => []),
    serverApiGet<unknown>(`/site/editions/${edition_id}/mappools`, {
      revalidate: 30,
    }).catch(() => []),
  ])

  const fallback = (
    <PortalRoundsClient
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      initialEdition={initialEdition}
      initialRounds={initialRounds}
      initialMappools={initialMappools}
    />
  )

  return (
    <PortalSystemPage
      portal={initialEdition?.portal}
      systemKey="rounds"
      moduleProps={{
        lng,
        tournamentId: tournament_id,
        editionId: edition_id,
        initialEdition,
        initialRounds,
        initialMappools,
      }}
      fallback={fallback}
    />
  )
}
