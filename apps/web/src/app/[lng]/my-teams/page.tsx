import type { Metadata } from "next"
import { Suspense } from "react"
import { t } from "@osutourney/i18n"
import { MyTeamsClient } from "./my-teams-client"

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
    title: t(lng, "myTeams.title"),
    description: t(lng, "myTeams.description"),
    alternates: { canonical: `/${lng}/my-teams` },
  }
}

export default async function MyTeamsPage({ params }: { params: Promise<Params> }) {
  const { lng } = await params
  return (
    <Suspense>
      <MyTeamsClient lng={lng} />
    </Suspense>
  )
}
