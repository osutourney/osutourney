"use client"

import type { EmbedData } from "@osutourney/portal"
import { useQuery } from "@tanstack/react-query"
import type { SitePortalBundle } from "@/features/site/api"
import { getSitePortalBundle } from "@/features/site/api"
import { buildPortalEmbedsFromBundle } from "@/features/site/build-portal-embeds"
import { PORTAL_BUNDLE_QUERY_SOURCES } from "@/features/site/portal-bundle-query"
import type { EditionModules } from "@/lib/edition-portal-theme"

export function usePortalEmbeds({
  editionId,
  tournamentId,
  lng,
  modules,
  preview,
  matchLabel,
  initialBundle,
}: {
  editionId: string
  tournamentId: string
  lng: string
  modules: EditionModules
  preview?: boolean
  matchLabel: string
  initialBundle?: SitePortalBundle | Record<string, unknown> | null
}): { embeds: EmbedData; isLoading: boolean } {
  const bundle = useQuery({
    queryKey: ["portal-bundle", editionId, PORTAL_BUNDLE_QUERY_SOURCES.join(",")],
    queryFn: () =>
      getSitePortalBundle(editionId, { sources: [...PORTAL_BUNDLE_QUERY_SOURCES] }),
    initialData: initialBundle
      ? (initialBundle as SitePortalBundle)
      : undefined,
  })

  return {
    embeds: buildPortalEmbedsFromBundle({
      bundle: bundle.data,
      editionId,
      tournamentId,
      lng,
      modules,
      preview,
      matchLabel,
    }),
    isLoading: bundle.isLoading && !bundle.data,
  }
}
