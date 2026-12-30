"use client"

import { type SitePageDto } from '@osutourney/contracts/site-pages';
import { readTournamentLanguage } from '@osutourney/rules/tournament-language';
import { EmptyState } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { Suspense, useMemo, type ReactNode } from "react"
import { PortalDraftBanner } from "@/components/portal-draft-banner"
import { PortalShell } from "@/components/shells/portal-shell"
import { TournamentLanguage } from "@/features/i18n/tournament-locale"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getSiteEditions, getTournamentCards, type TournamentCard } from "@/features/site/api"
import { useEditionPortalData } from "@/features/site/use-edition-portal-data"
import {
  editionModules,
  isPortalRouteEnabled,
} from "@/lib/edition-portal-theme"
import type { SidebarMenuGroup } from "@/lib/sidebar-sheet"
import { useParams, usePathname } from "next/navigation"

/** Read by the server layout; `null` when it could not (a draft, an API error): the browser asks. */
export type EditionPortalInitial = {
  edition: Record<string, unknown> | null
  card: Record<string, unknown> | null
  editions: Record<string, unknown>[] | null
  pages: SitePageDto[] | null
  /** The menu of the sidebar sheet; `null` shows the built-in one. */
  sidebar: SidebarMenuGroup[] | null
}

type LayoutProps = { initial: EditionPortalInitial; children: ReactNode }

function EditionPortalLayoutInner({ initial, children }: LayoutProps) {
  const { lng, tournament_id, edition_id } = useParams<{
    lng: string
    tournament_id: string
    edition_id: string
  }>()
  const pathname = usePathname()
  const { t } = useSiteI18n(lng)
  const edition = useEditionPortalData(edition_id, initial.edition)
  const data = (edition.data ?? null) as Record<string, unknown> | null
  const modules = useMemo(() => editionModules(data), [data])
  const routeKey = pathname.split("/editions/")[1]?.split("/")[1] ?? "overview"
  const routeEnabled = isPortalRouteEnabled(routeKey, modules)
  const name =
    data && typeof data.name === "string" ? String(data.name) : undefined
  const cards = useQuery({
    queryKey: ["site-tournament-card", tournament_id],
    queryFn: () =>
      getTournamentCards({ tournament_ids: [tournament_id], edition_ids: [] }),
    initialData: initial.card ? [initial.card as TournamentCard] : undefined,
    staleTime: 60_000,
  })
  const editionsQuery = useQuery({
    queryKey: ["site-tournament-editions", tournament_id],
    queryFn: () => getSiteEditions(tournament_id),
    initialData: initial.editions ?? undefined,
    staleTime: 60_000,
  })
  const editions = Array.isArray(editionsQuery.data) ? editionsQuery.data : []
  const card = Array.isArray(cards.data) ? cards.data[0] : undefined
  const tournamentName =
    card && typeof card.name === "string" ? String(card.name) : undefined
  const tournamentIcon =
    card && typeof card.icon === "string"
      ? String(card.icon)
      : card && typeof card.logoUrl === "string"
        ? String(card.logoUrl)
        : null

  const shell = (
    <PortalShell
      lng={lng}
      tournamentId={tournament_id}
      editionId={edition_id}
      editionName={name}
      tournamentName={tournamentName}
      tournamentIcon={tournamentIcon}
      edition={data}
      editions={editions}
      themeSources={{
        tournament: card ?? undefined,
        edition: data ?? undefined,
        divisions: (data?.divisions as unknown[] | undefined) ?? [],
      }}
      preview={edition.preview}
      initialPages={initial.pages}
      menu={initial.sidebar}
    >
      {edition.preview ? <PortalDraftBanner lng={lng} /> : null}
      {routeEnabled ? (
        children
      ) : (
        <EmptyState
          title={t("edition.moduleDisabledTitle")}
          description={t("edition.moduleDisabled")}
        />
      )}
    </PortalShell>
  )
  // The server does not see drafts: their language comes with the staff copy of the edition.
  if (!edition.preview || !data) return shell
  const settings = (data.tournament as { settings?: unknown } | undefined)?.settings
  return <TournamentLanguage locale={readTournamentLanguage(settings)}>{shell}</TournamentLanguage>
}

export function EditionPortalLayout({ initial, children }: LayoutProps) {
  return (
    <Suspense fallback={null}>
      <EditionPortalLayoutInner initial={initial}>{children}</EditionPortalLayoutInner>
    </Suspense>
  )
}
