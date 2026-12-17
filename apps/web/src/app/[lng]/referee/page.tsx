import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { RefereeClient } from "./referee-client"

type Params = { lng: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng } = await params
  return {
    title: t(lng, "nav.referee"),
    description: t(lng, "referee.subtitle"),
    openGraph: {
      title: t(lng, "nav.referee"),
      description: t(lng, "referee.subtitle"),
      images: [{ url: "/marketing/referee-hero.png" }],
    },
    alternates: { canonical: `/${lng}/referee` },
  }
}

export default async function RefereePage({ params }: { params: Promise<Params> }) {
  const { lng } = await params
  return <RefereeClient lng={lng} />
}
