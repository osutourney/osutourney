import type { Metadata } from "next"
import { Suspense } from "react"
import { t } from "@osutourney/i18n"
import { CommandsClient } from "./commands-client"
import { JsonLd } from "@/components/seo/json-ld"
import { catalogToBotHelp } from "@/features/site/bot-commands-map"
import { publicPageMetadata } from "@/lib/site-seo"
import { serverApiGet } from "@/lib/server-api"

type Params = { lng: string }

type CatalogResponse = {
  groups?: Array<{
    name: string
    description: string
    commands: Array<{ name: string; description: string; permission?: string }>
  }>
  notes?: string[]
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng } = await params
  return publicPageMetadata({
    lng,
    pathWithoutLng: "/commands",
    title: t(lng, "commands.title"),
    description: t(lng, "commands.description"),
  })
}

export default async function CommandsPage({ params }: { params: Promise<Params> }) {
  const { lng } = await params
  let groups: ReturnType<typeof catalogToBotHelp> = []
  let notes: string[] | undefined
  let error: string | null = null
  try {
    const data = await serverApiGet<CatalogResponse>(`/bot-commands?lang=${encodeURIComponent(lng)}`, {
      revalidate: 3600,
    })
    groups = catalogToBotHelp(data.groups ?? [])
    notes = data.notes
  } catch {
    error = "load"
  }

  const faqEntities = groups.flatMap((group) =>
    group.commands.slice(0, 12).map((cmd) => ({
      "@type": "Question",
      name: cmd.name,
      acceptedAnswer: {
        "@type": "Answer",
        text: cmd.description,
      },
    })),
  )

  return (
    <>
      {faqEntities.length ? (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faqEntities.slice(0, 40),
          }}
        />
      ) : null}
      <Suspense>
        <CommandsClient
          categories={groups.map((group) => group.name)}
          notes={notes}
          error={error}
        />
      </Suspense>
    </>
  )
}
