import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { PublicMatchDetailClient } from "./match-detail-client"
import { SiteView } from "@/features/site-pages/site-view"
import { editionPageMetadata } from "@/lib/site-seo"
import { serverApiGet } from "@/lib/server-api"

type Params = {
  lng: string
  tournament_id: string
  edition_id: string
  match_id: string
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id, match_id } = await params
  return editionPageMetadata(tournament_id, edition_id, lng, {
    titleSuffix: t(lng, "common.match"),
    pathSuffix: `/matches/${match_id}`,
    description: t(lng, "edition.matchDetailDescription"),
  })
}

export default async function PublicMatchDetailPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id, match_id } = await params
  const [initialMatch, initialTeamScores, initialMapScores] = await Promise.all([
    serverApiGet<Record<string, unknown>>(
      `/site/competition/matches/${encodeURIComponent(match_id)}`,
      { revalidate: 30 },
    ).catch(() => null),
    serverApiGet<unknown[]>(
      `/site/competition/matches/${encodeURIComponent(match_id)}/team-scores`,
      { revalidate: 30 },
    ).catch(() => [] as unknown[]),
    serverApiGet<unknown[]>(
      `/site/competition/matches/${encodeURIComponent(match_id)}/match-scores`,
      { revalidate: 30 },
    ).catch(() => [] as unknown[]),
  ])

  const fallback = (
    <PublicMatchDetailClient
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      matchId={match_id}
      initialMatch={initialMatch}
      initialTeamScores={initialTeamScores}
      initialMapScores={initialMapScores}
    />
  )

  return (
    <SiteView scope={{ kind: "edition", id: edition_id }} viewKey="match_detail" fallback={fallback} />
  )
}