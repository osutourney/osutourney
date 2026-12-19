import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { FreeAgentsClient } from "./free-agents-client"
import { SiteView } from "@/features/site-pages/site-view"
import { editionPageMetadata } from "@/lib/site-seo"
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
  const { edition_id } = await params
  const initialItems = await serverApiGet<unknown>(
    `/site/editions/${edition_id}/free-agents?page=1&limit=20`,
    { revalidate: 60 },
  ).catch(() => [])
  const fallback = <FreeAgentsClient editionId={edition_id} initialItems={initialItems} />

  return (
    <SiteView scope={{ kind: "edition", id: edition_id }} viewKey="free_agents" fallback={fallback} />
  )
}
