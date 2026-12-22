import type { Metadata } from "next"
import { Suspense } from "react"
import { t } from "@osutourney/i18n"
import { TournamentsDirectoryClient } from "./tournaments-directory-client"
import { loadTournamentDirectoryCards } from "@/features/site/load-tournament-directory"
import { serverApiSend } from "@/lib/server-api"
import { SiteContent } from "@/components/site-content"
import { JsonLd } from "@/components/seo/json-ld"
import { itemListJsonLd, publicPageMetadata } from "@/lib/site-seo"

type Params = { lng: string }

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>
}): Promise<Metadata> {
  const { lng } = await params
  return publicPageMetadata({
    lng,
    pathWithoutLng: "/tournaments",
    title: t(lng, "tournaments.title"),
    description: t(lng, "tournaments.description"),
  })
}

export default async function TournamentsPage({
  params,
}: {
  params: Promise<Params>
}) {
  const { lng } = await params
  const initial = await loadTournamentDirectoryCards("", 1, 20, {}, serverApiSend).catch(
    () => null,
  )

  const listItems = (initial?.items ?? [])
    .map((card) => {
      const id = String(card.tournament_id ?? card.id ?? "")
      if (!id) return null
      return {
        name: String(card.name ?? id),
        path: `/${lng}/tournaments/${id}`,
      }
    })
    .filter((row): row is { name: string; path: string } => row != null)

  return (
    <SiteContent>
      {listItems.length ? (
        <JsonLd
          data={itemListJsonLd({
            name: t(lng, "tournaments.title"),
            description: t(lng, "tournaments.description"),
            items: listItems,
          })}
        />
      ) : null}
      <Suspense>
        <TournamentsDirectoryClient initial={initial} />
      </Suspense>
    </SiteContent>
  )
}
