import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { DocsClient } from "./docs-client"

type Params = { lng: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng } = await params
  return {
    title: t(lng, "docs.title"),
    description: t(lng, "docs.description"),
    openGraph: {
      title: t(lng, "docs.title"),
      description: t(lng, "docs.description"),
    },
    alternates: { canonical: `/${lng}/docs` },
  }
}

export default function DocsPage() {
  return <DocsClient />
}