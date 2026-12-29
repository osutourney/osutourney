"use client"

import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"
import { editionModules } from "@/lib/edition-portal-theme"
import { getEdition, getTournament } from "@/lib/dashboard-api"

/**
 * Edition, tournament and resolved module flags. Shares the `dash-edition` and
 * `dash-tournament` cache entries with the dashboard shell.
 */
export function useEditionModules(
  edition_id: string | undefined,
  tournament_id: string | undefined,
) {
  const edition = useQuery({
    queryKey: ["dash-edition", edition_id ?? ""],
    queryFn: () => getEdition(String(edition_id)),
    enabled: Boolean(edition_id),
    staleTime: 60_000,
  })
  const tournament = useQuery({
    queryKey: ["dash-tournament", tournament_id ?? ""],
    queryFn: () => getTournament(String(tournament_id)),
    enabled: Boolean(tournament_id),
    staleTime: 60_000,
  })
  const modules = useMemo(
    () =>
      editionModules({
        ...(edition.data ?? {}),
        tournament: tournament.data ?? undefined,
      } as Record<string, unknown>),
    [edition.data, tournament.data],
  )
  return {
    edition: edition.data,
    tournament: tournament.data,
    modules,
    isLoading: edition.isLoading || tournament.isLoading,
  }
}
