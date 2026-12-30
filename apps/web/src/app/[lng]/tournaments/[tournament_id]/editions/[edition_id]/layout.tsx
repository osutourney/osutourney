import type { ReactNode } from "react"
import { EditionPortalLayout } from "@/features/site/edition-portal-layout"
import { loadSidebarMenu } from "@/features/site-pages/load-sidebar-menu"
import {
  fetchSiteEdition,
  fetchSiteEditionPages,
  fetchSiteTournament,
  fetchSiteTournamentEditions,
} from "@/lib/site-seo"

type Params = { lng: string; tournament_id: string; edition_id: string }

/** The sidebar and header data come with the page: the browser asks for none of it on arrival. */
export default async function EditionLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<Params>
}) {
  const { lng, tournament_id, edition_id } = await params
  const [edition, card, editions, pages, sidebar] = await Promise.all([
    fetchSiteEdition(edition_id),
    fetchSiteTournament(Number(tournament_id)),
    fetchSiteTournamentEditions(tournament_id),
    fetchSiteEditionPages(edition_id),
    loadSidebarMenu(lng, edition_id),
  ])
  return (
    <EditionPortalLayout
      initial={{
        edition,
        card,
        editions,
        sidebar,
        // The navigation only asks whether a sheet has source: sending it would weigh on every page.
        pages: pages?.map((page) => ({ ...page, bbcode: page.bbcode ? "…" : null })) ?? null,
      }}
    >
      {children}
    </EditionPortalLayout>
  )
}
