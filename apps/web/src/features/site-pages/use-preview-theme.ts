"use client"

import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"
import { getSiteEditions, getTournamentCards } from "@/features/site/api"
import { getEdition } from "@/lib/dashboard-api"
import { editionThemeStyle } from "@/lib/edition-portal-theme"
import { siteThemeStyle } from "@/lib/site-theme"
import type { SitePagesScope } from "./site-pages-api"

/** The theme the public shells put around the sheets of `scope`; empty until it loads. */
export function usePreviewTheme(scope: SitePagesScope | null): Record<string, string> {
  const editionId = scope?.kind === "edition" ? scope.id : null
  // Same key as the portal preview (`use-edition-portal-data`): drafts included.
  const edition = useQuery({
    queryKey: ["site-edition", editionId, "preview"],
    queryFn: () => getEdition(editionId!, true),
    enabled: editionId !== null,
    staleTime: 60_000,
  })
  const data = (edition.data ?? null) as Record<string, unknown> | null
  const owner = (data?.tournament as { id?: unknown } | undefined)?.id ?? data?.tournament_id ?? data?.tournamentId
  const ownerId = owner != null ? String(owner) : null
  const tournamentId = scope?.kind === "tournament" ? scope.id : ownerId

  const cards = useQuery({
    queryKey: ["site-tournament-card", tournamentId],
    queryFn: () => getTournamentCards({ tournament_ids: [tournamentId!], edition_ids: [] }),
    enabled: tournamentId !== null,
    staleTime: 60_000,
  })
  const editions = useQuery({
    queryKey: ["site-tournament-editions", tournamentId],
    queryFn: () => getSiteEditions(tournamentId!),
    enabled: scope?.kind === "tournament",
    staleTime: 60_000,
  })
  const card = cards.data?.[0]
  const latest = Array.isArray(editions.data) ? editions.data[0] : undefined

  return useMemo(() => {
    const kind = scope?.kind
    if (!kind) return {}
    if (kind === "tournament") {
      return siteThemeStyle({ tournament: card, edition: card ?? latest }) as Record<string, string>
    }
    return editionThemeStyle({
      tournament: card,
      edition: data ?? undefined,
      divisions: (data?.divisions as unknown[] | undefined) ?? [],
    })
  }, [scope?.kind, card, latest, data])
}
