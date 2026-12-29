import { useQuery } from "@tanstack/react-query"
import { getMatchByLobby } from "@/features/competition/api"

/** A lobby carries no match reference: the match points at its lobby. */
export function useLobbyMatch(lobbyId: string) {
  return useQuery({
    queryKey: ["lobby-match", lobbyId],
    queryFn: async () => (await getMatchByLobby(lobbyId)) ?? null,
    enabled: Boolean(lobbyId),
  })
}
