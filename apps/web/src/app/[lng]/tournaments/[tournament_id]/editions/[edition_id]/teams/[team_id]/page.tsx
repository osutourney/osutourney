import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { PortalEntityDetail } from "@/features/site/portal-entity-detail"
import { PortalSystemPage } from "@/features/portal-editor/portal-module-registry"
import { editionPageMetadata, fetchSiteEdition } from "@/lib/site-seo"
import { serverApiGet } from "@/lib/server-api"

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
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(lng, "edition.teams"),
    pathSuffix: "/teams",
    description: t(lng, "edition.teams"),
  })
}

export default async function EditionTeamDetailPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id, team_id } = await params
  const [initialEdition, initial] = await Promise.all([
    fetchSiteEdition(edition_id),
    serverApiGet<Record<string, unknown>>(`/site/teams/${team_id}`, {
      revalidate: 30,
    }).catch(() => null),
  ])

  const fallback = (
    <PortalEntityDetail
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      kind="team"
      entityId={team_id}
      initial={initial}
    />
  )

  return (
    <PortalSystemPage
      portal={initialEdition?.portal}
      systemKey="team_detail"
      moduleProps={{
        lng,
        tournamentId: tournament_id,
        editionId: edition_id,
        initialEdition,
        entityId: team_id,
        initialEntity: initial,
      }}
      fallback={fallback}
    />
  )
}