import type { Metadata } from "next"
import { Suspense } from "react"
import { t } from "@osutourney/i18n"
import { RouteLoading } from "@/components/feedback/route-loading"
import { SiteView } from "@/features/site-pages/site-view"
import { EditionStatsClient } from "./stats-client"
import type { SiteStatsRound } from "@/features/site/api"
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
    titleSuffix: t(lng, "edition.stats"),
    pathSuffix: "/stats",
    description: t(lng, "edition.statsDescription"),
  })
}

export default async function EditionStatsPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { edition_id } = await params
  const initialBundle = await serverApiGet<{
      rounds: SiteStatsRound[]
      overview: Record<string, unknown>
      leaderboard: unknown
      picks: unknown
      mvp: import("@/features/site/api").SiteStatsMvp
  }>(`/site/stats/editions/${edition_id}/stats-bundle`, { revalidate: 60 }).catch(() => null)

  const fallback = (
    <Suspense fallback={<RouteLoading />}>
      <EditionStatsClient
        editionId={edition_id}
        initialRounds={initialBundle?.rounds ?? null}
        initialOverview={initialBundle?.overview ?? null}
        initialLeaderboard={initialBundle?.leaderboard}
        initialPicks={initialBundle?.picks}
        initialMvp={initialBundle?.mvp ?? null}
      />
    </Suspense>
  )

  return (
    <SiteView scope={{ kind: "edition", id: edition_id }} viewKey="stats" fallback={fallback} />
  )
}
