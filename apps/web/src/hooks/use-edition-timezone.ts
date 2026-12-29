"use client"

import { useQuery } from "@tanstack/react-query"
import { resolveTournamentTimezone } from "@/lib/tournament-timezone"
import { getEdition, getTournament } from "@/lib/dashboard-api"

/** IANA timezone of an edition (edition setting → tournament setting → UTC). */
export function useEditionTimezone(editionId: string | undefined): string {
  const edition = useQuery({
    queryKey: ["dash-edition", editionId ?? ""],
    queryFn: () => getEdition(String(editionId)),
    enabled: Boolean(editionId),
    staleTime: 60_000,
  })
  const tournamentId = String(edition.data?.tournament_id ?? "")
  const tournament = useQuery({
    queryKey: ["dash-tournament", tournamentId],
    queryFn: () => getTournament(tournamentId),
    enabled: Boolean(tournamentId),
    staleTime: 60_000,
  })
  return resolveTournamentTimezone(tournament.data?.settings, edition.data?.settings)
}