import type { Metadata } from "next"
import { locales, t } from "@osutourney/i18n"
import { DOCS_SLUGS, isDocsSlug } from "@/features/site/docs-slugs"
import { notFound } from "next/navigation"
import { DocsArticle } from "./docs-article"

type Params = { lng: string; slug: string }

export function generateStaticParams() {
  return locales.flatMap((lng) => DOCS_SLUGS.map((slug) => ({ lng, slug })))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng, slug } = await params
  if (!isDocsSlug(slug)) {
    return { title: t(lng, "docs.unknownTitle") }
  }
  const title = t(lng, `docs.articles.${slug}.title`)
  const description = t(lng, `docs.articles.${slug}.summary`)
  return {
    title,
    description,
    openGraph: { title, description },
    alternates: { canonical: `/${lng}/docs/${slug}` },
  }
}

export default async function DocsArticlePage({ params }: { params: Promise<Params> }) {
  const { lng, slug } = await params
  if (!isDocsSlug(slug)) notFound()

  return <DocsArticle lng={lng} slug={slug} />
}