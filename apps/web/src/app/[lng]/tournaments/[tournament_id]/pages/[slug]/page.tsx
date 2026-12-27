import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Heading } from "@osutourney/ui"
import { BbxCustomPage } from "@/features/site-pages/bbx-edition-page"
import { fetchSiteTournamentPage, tournamentPageMetadata } from "@/lib/site-seo"

type Params = { lng: string; tournament_id: string; slug: string }

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { lng, tournament_id, slug } = await params
  const page = await fetchSiteTournamentPage(tournament_id, slug)
  return tournamentPageMetadata(tournament_id, lng, {
    titleSuffix: page?.seoTitle?.trim() || page?.title || slug,
    pathSuffix: `/pages/${slug}`,
    description: page?.seoDescription?.trim() || undefined,
  })
}

/** Custom tournament page: a published bbxlang sheet served at `/pages/:slug`. */
export default async function TournamentCustomPage({ params }: { params: Promise<Params> }) {
  const { lng, tournament_id, slug } = await params
  const page = await fetchSiteTournamentPage(tournament_id, slug)
  if (!page?.bbcode || page.viewKey) notFound()
  return (
    <article className="site-sheet-page">
      <Heading level={1}>{page.title}</Heading>
      <BbxCustomPage lng={lng} scope={{ kind: "tournament", id: tournament_id }} source={page.bbcode} />
    </article>
  )
}
