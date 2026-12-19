import type { Metadata } from "next"
import { EditionHome } from "@/features/site/edition-home"
import { SiteView } from "@/features/site-pages/site-view"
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
}: {
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const initialEdition = await fetchSiteEdition(edition_id)

  const name = String(initialEdition?.name ?? "Edition")
  const description =
    typeof initialEdition?.description === "string" && initialEdition.description
      ? initialEdition.description
      : `Public portal for ${name}`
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
          startDate:
            typeof initialEdition?.startsAt === "string"
              ? initialEdition.startsAt
              : typeof initialEdition?.starts_at === "string"
                ? initialEdition.starts_at
                : null,
          endDate:
            typeof initialEdition?.endsAt === "string"
              ? initialEdition.endsAt
              : typeof initialEdition?.ends_at === "string"
                ? initialEdition.ends_at
                : null,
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
      <SiteView
        scope={{ kind: "edition", id: edition_id }}
        viewKey="home"
        fallback={
          <EditionHome
            lng={lng}
            tournamentId={tournament_id}
            editionId={edition_id}
            initialEdition={initialEdition}
          />
        }
      />
    </>
  )
}
