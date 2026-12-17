import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { EditionMyTeamClient } from "./my-team-client"
import { PortalSystemPage } from "@/features/portal-editor/portal-module-registry"
import { editionPageMetadata, fetchSiteEdition } from "@/lib/site-seo"

type Params = { lng: string; tournament_id: string; edition_id: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id } = await params
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(lng, "edition.myTeam"),
    pathSuffix: "/my-team",
    description: t(lng, "edition.myTeamDescription"),
  })
}

export default async function EditionMyTeamPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const initialEdition = await fetchSiteEdition(edition_id)

  const fallback = (
    <EditionMyTeamClient
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      initialEdition={initialEdition}
    />
  )

  return (
    <PortalSystemPage
      portal={initialEdition?.portal}
      systemKey="my_team"
      moduleProps={{ lng, tournamentId: tournament_id, editionId: edition_id, initialEdition }}
      fallback={fallback}
    />
  )
}