import type { Metadata } from "next"
import { TournamentDetailClient } from "./tournament-detail-client"
import { JsonLd } from "@/components/seo/json-ld"
import {
  breadcrumbJsonLd,
  sportsEventJsonLd,
  tournamentPageMetadata,
} from "@/lib/site-seo"
import { serverApiGet, serverApiSend } from "@/lib/server-api"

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

  let initialTournament: Record<string, unknown> | null = null
  let initialEditions: unknown[] | null = null

  try {
    const cards = await serverApiSend<Record<string, unknown>[]>(
      "/site/tournament-cards",
      "POST",
      { tournament_ids: [tournament_id], edition_ids: [] },
      { revalidate: 60 },
    )
    initialTournament =
      (Array.isArray(cards) ? cards[0] : undefined) ??
      ({ id: tournament_id, name: "Tournament" } as Record<string, unknown>)
  } catch {
    initialTournament = { id: tournament_id, name: "Tournament" }
  }

  try {
    initialEditions = await serverApiGet<unknown[]>(
      `/site/editions?tournamentId=${encodeURIComponent(tournament_id)}`,
      { revalidate: 60 },
    )
  } catch {
    initialEditions = []
  }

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
      <TournamentDetailClient
        lng={lng}
        tournamentId={tournament_id}
        initialTournament={initialTournament}
        initialEditions={initialEditions}
      />
    </>
  )
}
