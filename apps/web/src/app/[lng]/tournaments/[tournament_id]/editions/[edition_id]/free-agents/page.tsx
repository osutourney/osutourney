import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { FreeAgentsClient } from "./free-agents-client"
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
    titleSuffix: t(lng, "edition.freeAgents"),
    pathSuffix: "/free-agents",
    description: t(lng, "edition.freeAgentsDescription"),
  })
}

export default async function FreeAgentsPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const [initialEdition, initialItems] = await Promise.all([
    fetchSiteEdition(edition_id),
    serverApiGet<unknown>(
      `/site/editions/${edition_id}/free-agents?page=1&limit=20`,
      { revalidate: 60 },
    ).catch(() => []),
  ])
  const fallback = <FreeAgentsClient editionId={edition_id} initialItems={initialItems} />

  return (
    <PortalSystemPage
      portal={initialEdition?.portal}
      systemKey="free_agents"
      moduleProps={{
        lng,
        tournamentId: tournament_id,
        editionId: edition_id,
        initialEdition,
        initialItems,
      }}
      fallback={fallback}
    />
  )
}
