import { apiGet, apiSend } from "@/lib/api"

const base = "/dashboard/competition"

export async function listRounds(editionId: number, params?: Record<string, string>) {
  const qs = new URLSearchParams({ editionId: String(editionId), ...(params ?? {}) })
  return apiGet<unknown>(`${base}/rounds?${qs}`)
}

export async function createRound(body: unknown) {
  return apiSend(`${base}/rounds`, "POST", body)
}

export async function patchRound(round_id: string, body: unknown) {
  return apiSend(`${base}/rounds/${round_id}`, "PATCH", body)
}

export async function deleteRound(round_id: string) {
  return apiSend(`${base}/rounds/${round_id}`, "DELETE")
}

export async function listBrackets(divisionId: number) {
  return apiGet<unknown[]>(`${base}/brackets?divisionId=${encodeURIComponent(divisionId)}`)
}

export async function getBracket(bracket_id: string) {
  return apiGet<Record<string, unknown>>(`${base}/brackets/${bracket_id}`)
}

export async function listBracketNodes(bracket_id: string) {
  return apiGet<unknown[]>(`${base}/brackets/${bracket_id}/nodes`)
}

export async function createBracket(body: unknown) {
  return apiSend(`${base}/brackets`, "POST", body)
}

export async function patchBracket(bracket_id: string, body: unknown) {
  return apiSend(`${base}/brackets/${bracket_id}`, "PATCH", body)
}

export async function deleteBracket(bracket_id: string) {
  return apiSend(`${base}/brackets/${bracket_id}`, "DELETE")
}

export async function createBracketNode(bracket_id: string, body: unknown) {
  return apiSend(`${base}/brackets/${bracket_id}/nodes`, "POST", body)
}

/** Auto-generate the edition bracket (nodes + sync/async lobbies). */
export async function generateEditionBracket(
  edition_id: string,
  body: { round_id?: string; division_id?: string; mode?: "sync" | "async"; force?: boolean } = {},
) {
  return apiSend(`${base}/editions/${edition_id}/bracket/generate`, "POST", body)
}

/** Create the rounds every division is missing and refresh statuses and brackets. */
export async function ensureEditionRounds(edition_id: string) {
  return apiSend<{ created: number }>(`${base}/editions/${edition_id}/rounds/ensure`, "POST", {})
}

/** Idempotent refresh of round statuses and brackets for an edition. */
export async function syncEditionCompetition(edition_id: string) {
  return apiSend(`${base}/editions/${edition_id}/sync`, "POST", {})
}

/** Rebuild one node's lobbies after its sync/async mode changes. */
export async function ensureBracketNodeLobbies(
  node_id: string,
  body: { mode?: "sync" | "async" } = {},
) {
  return apiSend(`${base}/bracket-nodes/${node_id}/ensure-lobbies`, "POST", body)
}

export async function advanceBracketNode(node_id: string, winner_team_id: string) {
  return apiSend(`${base}/bracket-nodes/${node_id}/advance`, "POST", { winner_team_id })
}

export async function forfeitBracketNode(node_id: string, side: "home" | "away") {
  return apiSend(`${base}/bracket-nodes/${node_id}/forfeit`, "POST", { side })
}

/** Win by default on a lobby match (no bracket advance). Prefer `forfeitBracketNode` on bracket nodes. */
export async function forfeitLobby(
  lobby_id: string,
  body: { side?: "home" | "away"; winner_team_id?: string },
) {
  return apiSend(`${base}/lobbies/${lobby_id}/forfeit`, "POST", body)
}

export async function patchBracketNodeState(
  node_id: string,
  state: Record<string, unknown>,
) {
  return apiSend(`${base}/bracket-nodes/${node_id}`, "PATCH", { state })
}

export async function listLobbies(editionId: number, params?: Record<string, string>) {
  const qs = new URLSearchParams({ editionId: String(editionId), ...(params ?? {}) })
  return apiGet<unknown>(`${base}/lobbies?${qs}`)
}

export async function createLobby(body: unknown) {
  return apiSend<Record<string, unknown>>(`${base}/lobbies`, "POST", body)
}

export async function getLobby(lobby_id: string) {
  return apiGet<Record<string, unknown>>(`${base}/lobbies/${lobby_id}`)
}

export async function patchLobby(lobby_id: string, body: unknown) {
  return apiSend(`${base}/lobbies/${lobby_id}`, "PATCH", body)
}

export async function deleteLobby(lobby_id: string) {
  return apiSend(`${base}/lobbies/${lobby_id}`, "DELETE")
}

export async function lockLobbyScores(lobby_id: string) {
  return apiSend(`${base}/lobbies/${lobby_id}/lock-scores`, "POST", {})
}

export async function unlockLobbyScores(lobby_id: string) {
  return apiSend(`${base}/lobbies/${lobby_id}/unlock-scores`, "POST", {})
}

export async function scheduleLobby(lobby_id: string, scheduledAt: string) {
  return apiSend(`${base}/lobbies/${lobby_id}/schedule`, "POST", { scheduledAt })
}

export async function closeLobby(lobby_id: string, advance = false) {
  const qs = advance ? "?advance=true" : ""
  return apiSend(`${base}/lobbies/${lobby_id}/close${qs}`, "POST", {})
}

export async function assignLobbyRole(
  lobby_id: string,
  role: "referee" | "streamer" | "caster",
  user_id: string,
) {
  return apiSend(`${base}/lobbies/${lobby_id}/roles/${role}`, "POST", { user_id })
}

/** Adds `user_id` to the lobby's role list without replacing other staff. */
export async function joinLobbyRole(
  lobby_id: string,
  role: "referee" | "streamer" | "caster",
  user_id: string,
) {
  return apiSend(`${base}/lobbies/${lobby_id}/roles/${role}/join`, "POST", { user_id })
}

export async function leaveLobbyRole(
  lobby_id: string,
  role: "referee" | "streamer" | "caster",
  user_id: string,
) {
  return apiSend(`${base}/lobbies/${lobby_id}/roles/${role}/leave`, "POST", { user_id })
}

/** Ensures the lobby has a match row, optionally linked to a bracket node / teams. */
export async function ensureLobbyMatch(
  lobby_id: string,
  body: { home_team_id?: string | null; away_team_id?: string | null; bracket_node_id?: string | null },
) {
  return apiSend(`${base}/lobbies/${lobby_id}/match`, "POST", body)
}

export async function clearLobbyRole(
  lobby_id: string,
  role: "referee" | "streamer" | "caster",
) {
  return apiSend(`${base}/lobbies/${lobby_id}/roles/${role}`, "DELETE")
}

export async function applyLobbyAdvancement(lobby_id: string) {
  return apiSend(`${base}/lobbies/${lobby_id}/apply-advancement`, "POST", {})
}

export async function patchLobbyAdvancement(lobby_id: string, body: unknown) {
  return apiSend(`${base}/lobbies/${lobby_id}/advancement`, "PATCH", body)
}

export async function refereeDispatch(lobby_id: string, action: unknown) {
  return apiSend(`${base}/lobbies/${lobby_id}/referee_dispatch`, "POST", { action })
}

export async function getLobbyAutoref(lobby_id: string) {
  return apiGet<Record<string, unknown>>(`${base}/lobbies/${lobby_id}/autoref`)
}

export async function patchLobbyAutoref(
  lobby_id: string,
  body: { enabled: boolean; start?: boolean },
) {
  return apiSend<Record<string, unknown>>(`${base}/lobbies/${lobby_id}/autoref`, "PATCH", body)
}

export async function listMatches(editionId: number, params?: Record<string, string>) {
  const qs = new URLSearchParams({ editionId: String(editionId), ...(params ?? {}) })
  return apiGet<unknown>(`${base}/matches?${qs}`)
}

export async function getMatch(match_id: string) {
  return apiGet<Record<string, unknown>>(`${base}/matches/${match_id}`)
}

export async function patchMatch(match_id: string, body: unknown) {
  return apiSend(`${base}/matches/${match_id}`, "PATCH", body)
}

export async function scheduleMatch(match_id: string, scheduledAt: string) {
  return apiSend(`${base}/matches/${match_id}/schedule`, "POST", { scheduledAt })
}

export async function upsertTeamScore(body: unknown) {
  return apiSend(`${base}/team-scores`, "POST", body)
}

export async function upsertMatchScore(body: unknown) {
  return apiSend(`${base}/match-scores`, "POST", body)
}

export async function upsertPlayerScore(body: unknown) {
  return apiSend(`${base}/player-scores`, "POST", body)
}

export async function listMatchTeamScores(match_id: string) {
  return apiGet(`${base}/matches/${match_id}/team-scores`)
}

export async function listMatchScores(match_id: string) {
  return apiGet(`${base}/matches/${match_id}/match-scores`)
}

export async function importOsuScores(lobby_id: string, body: unknown) {
  return apiSend(`${base}/lobbies/${lobby_id}/import-osu-scores`, "POST", body)
}

export async function addLobbyTeam(lobby_id: string, team_id: string) {
  return apiSend(`${base}/lobbies/${lobby_id}/teams`, "POST", { team_id })
}

export async function removeLobbyTeam(lobby_id: string, team_id: string) {
  return apiSend(`${base}/lobbies/${lobby_id}/teams/${team_id}`, "DELETE")
}

export async function banchoInvite(
  lobby_id: string,
  body: { player_id?: string; playerId?: string },
) {
  return apiSend(`${base}/lobbies/${lobby_id}/bancho-invite`, "POST", body)
}

export async function banchoAddref(
  lobby_id: string,
  body?: { osu_id?: string; username?: string },
) {
  return apiSend(`${base}/lobbies/${lobby_id}/bancho-addref`, "POST", body ?? {})
}

export async function banchoFailover(lobby_id: string, body?: { worker_id?: string }) {
  return apiSend(`${base}/lobbies/${lobby_id}/bancho-failover`, "POST", body ?? {})
}

export async function generateQualifierLobbies(round_id: string, body?: unknown) {
  return apiSend(`/dashboard/rounds/${round_id}/generate-qualifier-lobbies`, "POST", body ?? {})
}

export async function autoScheduleEdition(edition_id: string, body?: unknown) {
  return apiSend(`/dashboard/editions/${edition_id}/auto-schedule`, "POST", body ?? {})
}

export async function autoScheduleRound(round_id: string, body?: unknown) {
  return apiSend(`/dashboard/rounds/${round_id}/auto-schedule`, "POST", body ?? {})
}

export async function getMatchCorrections(match_id: string) {
  return apiGet(`/dashboard/matches/${match_id}/corrections`)
}

export async function getLobbyDraft(lobby_id: string) {
  return apiGet(`${base}/lobbies/${lobby_id}/draft`)
}

export async function draftAction(
  lobby_id: string,
  action: "start" | "roll" | "choice" | "protect" | "ban" | "pick" | "play" | "undo",
  body?: unknown,
) {
  return apiSend(`${base}/lobbies/${lobby_id}/draft/${action}`, "POST", body ?? {})
}

export async function patchDraftScore(lobby_id: string, body: { red: number; blue: number }) {
  return apiSend(`${base}/lobbies/${lobby_id}/draft/score`, "PATCH", body)
}

export async function patchDraftSides(
  lobby_id: string,
  body: { red_team_id: string; blue_team_id: string },
) {
  return apiSend(`${base}/lobbies/${lobby_id}/draft/sides`, "PATCH", body)
}

export async function listRefereeReleases(matchId?: string) {
  const qs = matchId ? `?matchId=${encodeURIComponent(matchId)}` : ""
  return apiGet(`${base}/referee-releases${qs}`)
}

export async function createRefereeRelease(body: unknown) {
  return apiSend(`${base}/referee-releases`, "POST", body)
}

export async function publishRefereeRelease(id: number) {
  return apiSend(`${base}/referee-releases/${id}/publish`, "POST", {})
}

/** Async series: one shared draft per bracket node, played in both lobbies. */
export async function getSeriesDraft(node_id: string) {
  return apiGet(`${base}/bracket-nodes/${node_id}/series-draft`)
}

export async function seriesDraftAction(
  node_id: string,
  action:
    | "start"
    | "roll"
    | "choice"
    | "protect"
    | "ban"
    | "pick"
    | "tiebreaker"
    | "undo"
    | "import-scores"
    | "confirm"
    | "finalize",
  body?: unknown,
) {
  return apiSend(`${base}/bracket-nodes/${node_id}/series-draft/${action}`, "POST", body ?? {})
}

export async function patchMatchMeta(
  match_id: string,
  body: {
    streamUrl?: string
    vodUrl?: string
    eventLabel?: string
    hidden?: boolean
    broadcast?: {
      streamTitle?: string
      announcement?: string
      startingSoon?: string
    } | null
  },
) {
  return apiSend(`${base}/matches/${match_id}/meta`, "PATCH", body)
}