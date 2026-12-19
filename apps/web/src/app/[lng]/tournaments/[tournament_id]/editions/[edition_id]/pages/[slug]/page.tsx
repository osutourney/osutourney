import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Heading } from "@osutourney/ui"
import { BBCodeView } from "@/features/site-pages/bbcode-view"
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

/** Custom edition page: a published BBCode sheet served at `/pages/:slug`. */
export default async function EditionCustomPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { edition_id, slug } = await params
  const page = await fetchSiteEditionPage(edition_id, slug)
  if (!page?.bbcode) notFound()
  return (
    <article className="site-bbcode-page">
      <Heading level={1}>{page.title}</Heading>
      <BBCodeView source={page.bbcode} />
    </article>
  )
}
