import type { Metadata } from "next"
import type { EditionPortalDto, PortalPageDto } from "@osutourney/contracts"
import { PortalSlugClient } from "./portal-slug-client"
import {
  editionPageMetadata,
  fetchSiteEdition,
  fetchSitePortalBundle,
} from "@/lib/site-seo"

type Params = {
  lng: string
  tournament_id: string
  edition_id: string
  slug: string
}

function findPublishedPage(
  edition: Record<string, unknown> | null,
  slug: string,
): PortalPageDto | null {
  if (!edition) return null
  const portal = (edition.portal ?? { pages: [] }) as EditionPortalDto
  return (portal.pages ?? []).find((p) => p.published && p.slug === slug) ?? null
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id, slug } = await params
  const edition = await fetchSiteEdition(edition_id)
  const page = findPublishedPage(edition, slug)
  const pageTitle = page?.seoTitle?.trim() || page?.title || slug
  const description =
    page?.seoDescription?.trim() ||
    (page?.title ? `${page.title} — public portal page` : `Portal page ${slug}`)
  return editionPageMetadata(tournament_id, edition_id, lng, {
    title: pageTitle,
    titleSuffix: pageTitle,
    pathSuffix: `/pages/${slug}`,
    description,
    keywords: page?.seoKeywords,
  })
}

export default async function EditionPortalPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, edition_id, slug } = await params
  const [initialEdition, initialBundle] = await Promise.all([
    fetchSiteEdition(edition_id),
    fetchSitePortalBundle(edition_id),
  ])
  const initialPage = findPublishedPage(initialEdition, slug)

  return (
    <PortalSlugClient
      lng={lng}
      editionId={edition_id}
      slug={slug}
      initialEdition={initialEdition}
      initialPage={initialPage}
      initialBundle={initialBundle}
    />
  )
}
