import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { PortalPlayersClient } from "@/features/site/edition-portal-modules"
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
    titleSuffix: t(lng, "edition.players"),
    pathSuffix: "/players",
    description: t(lng, "edition.players"),
  })
}

export default async function EditionPlayersPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const [initialEdition, initialRows] = await Promise.all([
    fetchSiteEdition(edition_id),
    serverApiGet<unknown>(`/site/editions/${edition_id}/players?page=1&limit=20`, { revalidate: 30 }).catch(
      () => [],
    ),
  ])

  const fallback = (
    <PortalPlayersClient
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      initialEdition={initialEdition}
      initialRows={initialRows}
    />
  )

  return (
    <PortalSystemPage
      portal={initialEdition?.portal}
      systemKey="players"
      moduleProps={{ lng, tournamentId: tournament_id, editionId: edition_id, initialEdition, initialRows }}
      fallback={fallback}
    />
  )
}