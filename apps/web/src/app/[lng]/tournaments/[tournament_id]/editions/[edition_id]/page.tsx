import type { Metadata } from "next"
import { BbxEditionPage, type BbxSearchParams } from "@/features/site-pages/bbx-edition-page"
import { EditionReviews } from "@/features/community/feedback-sections"
import { JsonLd } from "@/components/seo/json-ld"
import {
  breadcrumbJsonLd,
  editionPageMetadata,
  fetchSiteEdition,
  sportsEventJsonLd,
} from "@/lib/site-seo"

type Params = { lng: string; tournament_id: string; edition_id: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { edition_id, tournament_id, lng } = await params
  return editionPageMetadata(tournament_id, edition_id, lng)
}

export default async function EditionPortalHomePage({
  params,
  searchParams,
}: {
  params: Promise<Params>
  searchParams: Promise<BbxSearchParams>
}) {
  const { lng, tournament_id, edition_id } = await params
  const initialEdition = await fetchSiteEdition(edition_id)

  const name = String(initialEdition?.name ?? "Edition")
  const description = `Public portal for ${name}`
  const path = `/${lng}/tournaments/${tournament_id}/editions/${edition_id}`
  const brand =
    initialEdition?.brand && typeof initialEdition.brand === "object"
      ? (initialEdition.brand as Record<string, unknown>)
      : {}
  const image =
    (typeof brand.cover === "string" && brand.cover)
    || (typeof brand.coverUrl === "string" && brand.coverUrl)
    || (typeof brand.banner === "string" && brand.banner)
    || null

  return (
    <>
      <JsonLd
        data={sportsEventJsonLd({
          name,
          description,
          url: path,
          image,
          startDate: initialEdition?.startsAt ?? null,
          endDate: initialEdition?.endsAt ?? null,
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "OsuTourney", path: `/${lng}` },
          { name: "Tournaments", path: `/${lng}/tournaments` },
          { name: String(tournament_id), path: `/${lng}/tournaments/${tournament_id}` },
          { name, path },
        ])}
      />
      <BbxEditionPage
        lng={lng}
        tournamentId={tournament_id}
        editionId={edition_id}
        view="home"
        searchParams={await searchParams}
      />
      <EditionReviews tournamentId={tournament_id} editionId={edition_id} />
    </>
  )
}
