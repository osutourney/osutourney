import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { PortalGroupsClient } from "@/features/site/edition-portal-groups"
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
    titleSuffix: t(lng, "edition.groups"),
    pathSuffix: "/groups",
    description: t(lng, "edition.groups"),
  })
}

export default async function EditionGroupsPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const [initialEdition, initialTeams] = await Promise.all([
    fetchSiteEdition(edition_id),
    serverApiGet<unknown[]>(`/site/editions/${edition_id}/teams`, { revalidate: 30 }).catch(
      () => [] as unknown[],
    ),
  ])

  const fallback = (
    <PortalGroupsClient
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      initialEdition={initialEdition}
      initialTeams={initialTeams}
    />
  )

  return (
    <PortalSystemPage
      portal={initialEdition?.portal}
      systemKey="groups"
      moduleProps={{
        lng,
        tournamentId: tournament_id,
        editionId: edition_id,
        initialEdition,
        initialRows: initialTeams,
      }}
      fallback={fallback}
    />
  )
}