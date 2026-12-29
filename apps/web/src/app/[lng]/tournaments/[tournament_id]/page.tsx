import type { Metadata } from "next"
import { BbxTournamentPage } from "@/features/site-pages/bbx-edition-page"
import { TournamentFeedback } from "@/features/community/feedback-sections"
import { JsonLd } from "@/components/seo/json-ld"
import {
  breadcrumbJsonLd,
  fetchSiteTournament,
  sportsEventJsonLd,
  tournamentPageMetadata,
} from "@/lib/site-seo"

type Params = { lng: string; tournament_id: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { tournament_id, lng } = await params
  return tournamentPageMetadata(tournament_id, lng)
}

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id } = await params

  const initialTournament = await fetchSiteTournament(Number(tournament_id))

  const name = String(initialTournament?.name ?? "Tournament")
  const description =
    typeof initialTournament?.description === "string" && initialTournament.description
      ? initialTournament.description
      : `Public tournament ${name}`
  const path = `/${lng}/tournaments/${tournament_id}`
  const image =
    (typeof initialTournament?.cover === "string" && initialTournament.cover)
    || (typeof initialTournament?.coverUrl === "string" && initialTournament.coverUrl)
    || (typeof initialTournament?.banner === "string" && initialTournament.banner)
    || null

  return (
    <>
      <JsonLd
        data={sportsEventJsonLd({
          name,
          description,
          url: path,
          image,
          startDate:
            typeof initialTournament?.starts_at === "string"
              ? initialTournament.starts_at
              : null,
          endDate:
            typeof initialTournament?.ends_at === "string"
              ? initialTournament.ends_at
              : null,
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "OsuTourney", path: `/${lng}` },
          { name: "Tournaments", path: `/${lng}/tournaments` },
          { name, path },
        ])}
      />
      <BbxTournamentPage lng={lng} tournamentId={tournament_id} />
      <TournamentFeedback tournamentId={tournament_id} />
    </>
  )
}
