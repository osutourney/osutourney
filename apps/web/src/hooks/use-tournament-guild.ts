import { useQuery } from "@tanstack/react-query"
import { getTournament } from "@/lib/dashboard-api"

/** Discord server the tournament works in; empty while loading or when none is linked. */
export function useTournamentGuildId(tournamentId: string | undefined): string {
  return useTournamentGuild(tournamentId).guildId
}

/** `missing` is only true once the tournament is known to have no server. */
export function useTournamentGuild(tournamentId: string | undefined): { guildId: string; missing: boolean } {
  const tournament = useQuery({
    queryKey: ["tournament-guild", tournamentId],
    queryFn: () => getTournament(tournamentId!),
    enabled: Boolean(tournamentId),
    staleTime: 60_000,
  })
  const guildId = tournament.data?.main_guild_id ?? ""
  return { guildId, missing: tournament.isSuccess && !guildId }
}
