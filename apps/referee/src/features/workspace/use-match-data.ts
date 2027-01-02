import { readNodeDraft } from "@osutourney/rules/node-draft"
import { mapWinnersFromScores } from "@osutourney/rules/referee-helpers"
import { sortBySlot } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"
import type { OpenMatchTab } from "../../lib/match-tabs"
import type { RefereeRemoteClient } from "../../lib/remote-api"

/** Everything a match workspace reads: lobby, draft, edition, match, teams and mappool. */
export function useMatchData(tab: OpenMatchTab, remote: RefereeRemoteClient) {
  const lobbyId = String(tab.lobby.id)
  const editionId = String(tab.edition.id)

  const lobbyQuery = useQuery({
    queryKey: ["ref-lobby", lobbyId],
    queryFn: () => remote.getLobby(lobbyId),
    initialData: tab.lobby,
  })

  const draftQuery = useQuery({
    queryKey: ["ref-lobby-draft", lobbyId],
    queryFn: () => remote.getLobbyDraft(lobbyId),
  })

  const editionQuery = useQuery({
    queryKey: ["ref-edition", editionId],
    queryFn: () => remote.getEdition(editionId),
    initialData: tab.edition,
  })

  const roundsQuery = useQuery({
    queryKey: ["ref-rounds", editionId],
    queryFn: () => remote.listRounds(editionId),
  })

  // The lobby carries no match reference: the match points at its lobby.
  const matchQuery = useQuery({
    queryKey: ["ref-match", lobbyId],
    queryFn: () => remote.getMatchByLobby(lobbyId),
  })
  const matchId = matchQuery.data?.id

  const homeTeamId = matchQuery.data?.home_team_id
  const awayTeamId = matchQuery.data?.away_team_id

  const mapScoresQuery = useQuery({
    queryKey: ["ref-match-scores", String(matchId ?? "")],
    queryFn: () => remote.listMatchScores(String(matchId)),
    enabled: matchId != null,
  })

  const mapWinners = useMemo(
    () => mapWinnersFromScores(
      Array.isArray(mapScoresQuery.data) ? mapScoresQuery.data : [],
      homeTeamId,
      awayTeamId,
    ),
    [mapScoresQuery.data, homeTeamId, awayTeamId],
  )

  const teamsQuery = useQuery({
    queryKey: ["edition-teams", editionId],
    queryFn: () => remote.listTeams(editionId),
  })

  const playersQuery = useQuery({
    queryKey: ["edition-players", editionId],
    queryFn: () => remote.listPlayers(editionId),
  })

  const mappoolsQuery = useQuery({
    queryKey: ["edition-mappools", editionId],
    queryFn: () => remote.listMappools(editionId),
  })

  const draft = readNodeDraft(draftQuery.data)
  const edition = editionQuery.data ?? tab.edition
  const lobby = lobbyQuery.data ?? tab.lobby
  const roundId = String(
    matchQuery.data?.round_id ?? lobby.round_id ?? "",
  )
  const round =
    (roundsQuery.data ?? []).find((r) => String(r.id) === roundId) ?? null

  const targetMappoolId =
    draft?.mappool_id ??
    (round?.settings as Record<string, unknown> | undefined)?.mappool_id ??
    mappoolsQuery.data?.find(
      (mp) => roundId && String(mp.round_id) === roundId,
    )?.id ??
    mappoolsQuery.data?.[0]?.id

  const mappoolDetailQuery = useQuery({
    queryKey: ["mappool-detail", String(targetMappoolId ?? "")],
    queryFn: () => remote.getMappool(String(targetMappoolId)),
    enabled: targetMappoolId != null,
  })

  const beatmaps = useMemo(() => {
    const rows = mappoolDetailQuery.data?.beatmaps
    return rows && sortBySlot(rows, (row) => String(row.slot ?? ""))
  }, [mappoolDetailQuery.data])

  return {
    lobbyId,
    draft,
    edition,
    lobby,
    round,
    match: matchQuery.data,
    matchId,
    homeTeamId,
    awayTeamId,
    mapWinners,
    teams: teamsQuery.data,
    players: playersQuery.data,
    beatmaps,
    targetMappoolId,
  }
}
