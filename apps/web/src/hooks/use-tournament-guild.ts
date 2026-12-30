import { useQuery } from "@tanstack/react-query"
import { getTournament } from "@/lib/dashboard-api"

/** Discord server the tournament works in; empty while loading or when none is linked. */
export function useTournamentGuildId(tournamentId: string | undefined): string {
  const tournament = useQuery({
    queryKey: ["tournament-guild", tournamentId],
    queryFn: () => getTournament(tournamentId!),
    enabled: Boolean(tournamentId),
    staleTime: 60_000,
  })
  return tournament.data?.main_guild_id ?? ""
}
