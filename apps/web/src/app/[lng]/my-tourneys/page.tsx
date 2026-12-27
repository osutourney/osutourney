import type { Metadata } from "next"
import { t } from "@osutourney/i18n"
import { Suspense } from "react"
import { MyTourneysClient } from "./my-tourneys-client"
import { noIndexRobots } from "@/lib/site-seo"

/** Auth-bound page — do not statically prerender (no session at build time). */
export const dynamic = "force-dynamic"

type Params = { lng: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng } = await params
  return {
    title: t(lng, "nav.myTourneys"),
    description: t(lng, "myTourneys.descriptionMeta"),
    robots: noIndexRobots,
  }
}

export default async function MyTourneysPage({ params }: { params: Promise<Params> }) {
  const { lng } = await params
  return (
    <Suspense>
      <MyTourneysClient lng={lng} />
    </Suspense>
  )
}