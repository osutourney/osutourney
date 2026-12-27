import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Heading } from "@osutourney/ui"
import { BbxCustomPage } from "@/features/site-pages/bbx-edition-page"
import { editionPageMetadata, fetchSiteEditionPage } from "@/lib/site-seo"

type Params = {
  lng: string
  tournament_id: string
  edition_id: string
  slug: string
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, tournament_id, edition_id, slug } = await params
  const page = await fetchSiteEditionPage(edition_id, slug)
  const pageTitle = page?.seoTitle?.trim() || page?.title || slug
  const description =
    page?.seoDescription?.trim() ||
    (page?.title ? `${page.title} — public edition page` : `Edition page ${slug}`)
  return editionPageMetadata(tournament_id, edition_id, lng, {
    title: pageTitle,
    titleSuffix: pageTitle,
    pathSuffix: `/pages/${slug}`,
    description,
    keywords: page?.seoKeywords,
  })
}

/** Custom edition page: a published bbxlang sheet served at `/pages/:slug`. */
export default async function EditionCustomPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng, edition_id, slug } = await params
  const page = await fetchSiteEditionPage(edition_id, slug)
  if (!page?.bbcode) notFound()
  return (
    <article className="site-sheet-page">
      <Heading level={1}>{page.title}</Heading>
      <BbxCustomPage lng={lng} scope={{ kind: "edition", id: edition_id }} source={page.bbcode} />
    </article>
  )
}
