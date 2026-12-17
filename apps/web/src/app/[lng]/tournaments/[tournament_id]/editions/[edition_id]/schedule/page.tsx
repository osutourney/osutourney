import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { PublicCompetitionList } from "../public-competition-list"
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
    titleSuffix: t(lng, "dashboard:nav.scheduling"),
    pathSuffix: "/schedule",
    description: t(lng, "edition.matchesDescription"),
  })
}

export default async function EditionSchedulePage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const [initialEdition, initialRows] = await Promise.all([
    fetchSiteEdition(edition_id),
    serverApiGet<unknown>(`/site/competition/editions/${edition_id}/matches?page=1&limit=20`, {
      revalidate: 30,
    }).catch(() => []),
  ])

  const fallback = (
    <PublicCompetitionList
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      resource="matches"
      initialEdition={initialEdition}
      initialRows={initialRows}
      titleOverride={t(lng, "dashboard:nav.scheduling")}
      descriptionOverride={t(lng, "edition.matchesDescription")}
      emptyOverride={t(lng, "edition.scheduleEmpty")}
    />
  )

  return (
    <PortalSystemPage
      portal={initialEdition?.portal}
      systemKey="schedule"
      moduleProps={{ lng, tournamentId: tournament_id, editionId: edition_id, initialEdition, initialRows }}
      fallback={fallback}
    />
  )
}