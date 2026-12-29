import type { ContributorView } from '@osutourney/contracts/read-views';
import type { Metadata } from "next"
import { Suspense } from "react"
import { t } from "@osutourney/i18n"
import { ContributorsClient } from "./contributors-client"
import { serverApiGet } from "@/lib/server-api"

type Params = { lng: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng } = await params
  return {
    title: t(lng, "contributors.title"),
    description: t(lng, "contributors.description"),
    openGraph: {
      title: t(lng, "contributors.title"),
      description: t(lng, "contributors.description"),
    },
    alternates: { canonical: `/${lng}/contributors` },
  }
}

export default async function ContributorsPage() {
  const initial = await serverApiGet<{ items: ContributorView[] }>("/site/contributors?page=1&limit=20", {
    revalidate: 300,
  }).catch(() => [])

  return (
    <Suspense>
      <ContributorsClient initial={initial} />
    </Suspense>
  )
}
