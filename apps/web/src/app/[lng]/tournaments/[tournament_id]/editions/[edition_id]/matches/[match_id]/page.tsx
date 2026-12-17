import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { PublicMatchDetailClient } from "./match-detail-client"
import { PortalSystemPage } from "@/features/portal-editor/portal-module-registry"
import { editionPageMetadata, fetchSiteEdition } from "@/lib/site-seo"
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
  const [initialEdition, initialMatch, initialTeamScores, initialMapScores] = await Promise.all([
    fetchSiteEdition(edition_id),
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
    <PortalSystemPage
      portal={initialEdition?.portal}
      systemKey="match_detail"
      moduleProps={{
        lng,
        tournamentId: tournament_id,
        editionId: edition_id,
        initialEdition,
        entityId: match_id,
        initialEntity: initialMatch,
        initialTeamScores,
        initialMapScores,
      }}
      fallback={fallback}
    />
  )
}