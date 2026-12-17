"use client"

import { EmptyState } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { Suspense, useMemo, type ReactNode } from "react"
import { PortalDraftBanner } from "@/components/portal-draft-banner"
import { PortalShell } from "@/components/shells/portal-shell"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { getSiteEditions, getTournamentCards } from "@/features/site/api"
import { useEditionPortalData } from "@/features/site/use-edition-portal-data"
import {
  editionModules,
  isPortalRouteEnabled,
} from "@/lib/edition-portal-theme"
import { useParams, usePathname } from "next/navigation"

function EditionPortalLayoutInner({ children }: { children: ReactNode }) {
  const { lng, tournament_id, edition_id } = useParams<{
    lng: string
    tournament_id: string
    edition_id: string
  }>()
  const pathname = usePathname()
  const { t } = useSiteI18n(lng)
  const edition = useEditionPortalData(edition_id)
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
    staleTime: 60_000,
  })
  const editionsQuery = useQuery({
    queryKey: ["site-tournament-editions", tournament_id],
    queryFn: () => getSiteEditions(tournament_id),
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

  return (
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
}

export default function EditionPortalLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <EditionPortalLayoutInner>{children}</EditionPortalLayoutInner>
    </Suspense>
  )
}
