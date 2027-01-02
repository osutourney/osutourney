import type { StaffConflict } from '@osutourney/contracts/competition';
import { env } from "@/lib/env"
import { toEntityId } from "@/lib/public-id"
import type {
  AutorefStateView,
  LobbyDraftView,
  MatchCorrectionStateView,
} from '@osutourney/contracts/read-views';
import type {
  BracketNodeView,
  BracketView,
  LobbyView,
  MatchListItemView,
  MatchScoreView,
  MatchView,
  RoundView,
} from '@osutourney/contracts/competition-views';
import type { FinalizeGroupStageInput, GroupStageView } from '@osutourney/rules/group-stage';
import type { Paged } from '@osutourney/contracts/pagination';
import { apiGet, apiSend } from "@/lib/api"


const base = "/dashboard/competition"

export async function listRounds(editionId: number, params?: Record<string, string>) {
  const qs = new URLSearchParams({ editionId: String(editionId), ...(params ?? {}) })
  return apiGet<RoundView[] | Paged<RoundView>>(`${base}/rounds?${qs}`)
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

/** Makes the seeds final with the teams that played, or waits for the rest again. */
export async function finalizeQualifierRound(round_id: number, closed: boolean) {
  return apiSend(`${base}/rounds/${round_id}/finalize-qualifier`, "POST", { closed })
}

/** Draw, tables and qualified teams of a group stage round. */
export async function getGroupStage(round_id: number) {
  return apiGet<GroupStageView>(`${base}/rounds/${round_id}/groups`)
}

/** Draws the groups again, or saves the ones given. */
export async function drawGroupStage(round_id: number, groups?: number[][]) {
  return apiSend<GroupStageView>(`${base}/rounds/${round_id}/groups/draw`, "POST", groups ? { groups } : {})
}

/** Closes the group stage and seeds the bracket, or opens it again. */
export async function finalizeGroupStage(round_id: number, input: Partial<FinalizeGroupStageInput>) {
  return apiSend<GroupStageView>(`${base}/rounds/${round_id}/groups/finalize`, "POST", input)
}

export async function listBrackets(divisionId: number) {
  return apiGet<BracketView[]>(`${base}/brackets?divisionId=${encodeURIComponent(divisionId)}`)
}

export async function listBracketNodes(bracket_id: string) {
  return apiGet<BracketNodeView[]>(`${base}/brackets/${bracket_id}/nodes`)
}

/** Auto-generate the edition bracket (nodes + sync/async lobbies). */
export async function generateEditionBracket(
  edition_id: string,
  body: { round_id?: string; division_id?: string; mode?: "sync" | "async"; force?: boolean } = {},
) {
  return apiSend(`${base}/editions/${edition_id}/bracket/generate`, "POST", {
    ...body,
    round_id: body.round_id ? toEntityId(body.round_id) : undefined,
    division_id: body.division_id ? toEntityId(body.division_id) : undefined,
  })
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

export async function forfeitBracketNode(node_id: string, side: "home" | "away") {
  return apiSend(`${base}/bracket-nodes/${node_id}/forfeit`, "POST", { side })
}

/** Win by default on a lobby match (no bracket advance). Prefer `forfeitBracketNode` on bracket nodes. */
export async function forfeitLobby(
  lobby_id: string,
  body: { side?: "home" | "away"; winner_team_id?: string },
) {
  return apiSend(`${base}/lobbies/${lobby_id}/forfeit`, "POST", {
    ...body,
    winner_team_id: body.winner_team_id ? toEntityId(body.winner_team_id) : undefined,
  })
}

export async function patchBracketNodeState(
  node_id: string,
  state: Record<string, unknown>,
) {
  return apiSend(`${base}/bracket-nodes/${node_id}`, "PATCH", { state })
}

export async function listLobbies(editionId: number, params?: Record<string, string>) {
  const qs = new URLSearchParams({ editionId: String(editionId), ...(params ?? {}) })
  return apiGet<LobbyView[] | Paged<LobbyView>>(`${base}/lobbies?${qs}`)
}

export async function createLobby(body: unknown) {
  return apiSend<Record<string, unknown>>(`${base}/lobbies`, "POST", body)
}

export async function getLobby(lobby_id: string) {
  return apiGet<LobbyView>(`${base}/lobbies/${lobby_id}`)
}

export async function patchLobby(lobby_id: string, body: unknown) {
  return apiSend(`${base}/lobbies/${lobby_id}`, "PATCH", body)
}

export async function deleteLobby(lobby_id: string) {
  return apiSend(`${base}/lobbies/${lobby_id}`, "DELETE")
}

export async function scheduleLobby(lobby_id: string, scheduledAt: string) {
  return apiSend(`${base}/lobbies/${lobby_id}/schedule`, "POST", { scheduledAt })
}

export async function closeLobby(lobby_id: string, advance = false) {
  const qs = advance ? "?advance=true" : ""
  return apiSend<{ waitingForWinner?: boolean }>(`${base}/lobbies/${lobby_id}/close${qs}`, "POST", {})
}

export async function assignLobbyRole(
  lobby_id: string,
  role: "referee" | "streamer" | "caster",
  user_id: string,
  primary?: boolean,
) {
  return apiSend(`${base}/lobbies/${lobby_id}/roles/${role}`, "POST", { user_id: toEntityId(user_id), primary })
}

export async function removeLobbyRole(
  lobby_id: string,
  role: "referee" | "streamer" | "caster",
  user_id: string,
) {
  return apiSend(`${base}/lobbies/${lobby_id}/roles/${role}/${user_id}`, "DELETE")
}

export async function setMatchTeams(match_id: string, teams: { home: string | null; away: string | null }) {
  return apiSend(`${base}/matches/${match_id}/teams`, "PUT", {
    home_team_id: teams.home == null ? null : toEntityId(teams.home),
    away_team_id: teams.away == null ? null : toEntityId(teams.away),
  })
}

/** Adds `user_id` to the lobby's role list without replacing other staff. */
export async function joinLobbyRole(
  lobby_id: string,
  role: "referee" | "streamer" | "caster",
  user_id: string,
) {
  return apiSend(`${base}/lobbies/${lobby_id}/roles/${role}/join`, "POST", { user_id: toEntityId(user_id) })
}

export async function leaveLobbyRole(
  lobby_id: string,
  role: "referee" | "streamer" | "caster",
  user_id: string,
) {
  return apiSend(`${base}/lobbies/${lobby_id}/roles/${role}/leave`, "POST", { user_id: toEntityId(user_id) })
}

export async function clearLobbyRole(
  lobby_id: string,
  role: "referee" | "streamer" | "caster",
) {
  return apiSend(`${base}/lobbies/${lobby_id}/roles/${role}`, "DELETE")
}

export const listStaffConflicts = (edition_id: string) =>
  apiGet<StaffConflict[]>(`/dashboard/competition/editions/${edition_id}/staff-conflicts`)

export async function requestStreamerAddref(lobby_id: string) {
  return apiSend(`${base}/lobbies/${lobby_id}/streamer-addref`, "POST", {})
}

export async function getLobbyAutoref(lobby_id: string) {
  return apiGet<AutorefStateView>(`${base}/lobbies/${lobby_id}/autoref`)
}

export async function patchLobbyAutoref(
  lobby_id: string,
  body: { enabled: boolean; start?: boolean },
) {
  return apiSend<Record<string, unknown>>(`${base}/lobbies/${lobby_id}/autoref`, "PATCH", body)
}

/** `panic` stops the autoreferee for people to run the room; `resume` gives it back. */
export async function dispatchReferee(lobby_id: string, type: "panic" | "resume") {
  return apiSend(`${base}/lobbies/${lobby_id}/referee_dispatch`, "POST", { type })
}

export async function listMatches(editionId: number, params?: Record<string, string>) {
  const qs = new URLSearchParams({ editionId: String(editionId), ...(params ?? {}) })
  return apiGet<MatchListItemView[] | Paged<MatchListItemView>>(`${base}/matches?${qs}`)
}

/** Empty when the lobby has no match yet. */
export async function getMatchByLobby(lobby_id: string) {
  return apiGet<MatchView | undefined>(`${base}/lobbies/${lobby_id}/match`)
}

export async function getMatch(match_id: string) {
  return apiGet<MatchView>(`${base}/matches/${match_id}`)
}

export async function upsertMatchScore(body: unknown) {
  return apiSend(`${base}/match-scores`, "POST", body)
}

export async function upsertPlayerScore(body: unknown) {
  return apiSend(`${base}/player-scores`, "POST", body)
}

export async function listMatchScores(match_id: string) {
  return apiGet<MatchScoreView[]>(`${base}/matches/${match_id}/match-scores`)
}

export async function importOsuScores(lobby_id: string, body: unknown) {
  return apiSend(`${base}/lobbies/${lobby_id}/import-osu-scores`, "POST", body)
}

export async function addLobbyTeam(lobby_id: string, team_id: string) {
  return apiSend(`${base}/lobbies/${lobby_id}/teams`, "POST", { team_id: toEntityId(team_id) })
}

export async function removeLobbyTeam(lobby_id: string, team_id: string) {
  return apiSend(`${base}/lobbies/${lobby_id}/teams/${team_id}`, "DELETE")
}

export async function banchoInvite(
  lobby_id: string,
  body: { player_id?: string; playerId?: string },
) {
  return apiSend(`${base}/lobbies/${lobby_id}/bancho-invite`, "POST", {
    player_id: body.player_id ? toEntityId(body.player_id) : undefined,
    playerId: body.playerId ? toEntityId(body.playerId) : undefined,
  })
}

export async function generateQualifierLobbies(round_id: string, body?: unknown) {
  return apiSend(`/dashboard/rounds/${round_id}/generate-qualifier-lobbies`, "POST", body ?? {})
}

export async function autoScheduleEdition(edition_id: string, body?: unknown) {
  return apiSend(`/dashboard/editions/${edition_id}/auto-schedule`, "POST", body ?? {})
}

export async function getMatchCorrections(match_id: string) {
  return apiGet<MatchCorrectionStateView>(`/dashboard/matches/${match_id}/corrections`)
}

export async function getLobbyDraft(lobby_id: string) {
  return apiGet<LobbyDraftView>(`${base}/lobbies/${lobby_id}/draft`)
}

export async function draftAction(
  lobby_id: string,
  action: "start" | "roll" | "choice" | "protect" | "ban" | "pick" | "play" | "undo" | "edit",
  body?: unknown,
) {
  return apiSend(`${base}/lobbies/${lobby_id}/draft/${action}`, "POST", body ?? {})
}

export async function patchDraftSides(
  lobby_id: string,
  body: { red_team_id: string; blue_team_id: string },
) {
  return apiSend(`${base}/lobbies/${lobby_id}/draft/sides`, "PATCH", {
    red_team_id: toEntityId(body.red_team_id),
    blue_team_id: toEntityId(body.blue_team_id),
  })
}

/** Async series: one shared draft per bracket node, played in both lobbies. */
export async function getSeriesDraft(node_id: string) {
  return apiGet<LobbyDraftView>(`${base}/bracket-nodes/${node_id}/series-draft`)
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
    | "edit"
    | "import-scores"
    | "confirm"
    | "finalize",
  body?: unknown,
) {
  return apiSend(`${base}/bracket-nodes/${node_id}/series-draft/${action}`, "POST", body ?? {})
}

export async function setMatchLinks(match_id: string, body: { streamUrls: string[]; vodUrls: string[] }) {
  return apiSend(`${base}/matches/${match_id}/links`, "PUT", body)
}

export async function patchMatchMeta(
  match_id: string,
  body: {
    streamUrls?: string[]
    vodUrls?: string[]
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

/** Teams, players and stages of a division, in the file the streaming client imports. */
export function streamingSetupExportUrl(editionId: string | number, divisionId: string | number) {
  return `${env.NEXT_PUBLIC_API_URL}/dashboard/editions/${editionId}/export/divisions/${divisionId}/streaming`
}

/** Setup and this match, in the file the streaming client imports. */
export function matchStreamingExportUrl(editionId: string | number, matchId: string | number) {
  return `${env.NEXT_PUBLIC_API_URL}/dashboard/editions/${editionId}/export/matches/${matchId}/streaming`
}
