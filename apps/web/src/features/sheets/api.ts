import { apiGet, apiSend, request } from "@/lib/api"

export async function listEditionSheets(edition_id: string) {
  return apiGet<unknown[]>(`/dashboard/editions/${edition_id}/sheets`)
}

export async function listTeamSheetsByTeam(team_id: string) {
  return apiGet<unknown[]>(`/dashboard/teams/${team_id}/sheets`)
}

export async function listUserTeamSheets(team_id?: string) {
  const qs = team_id ? `?team_id=${encodeURIComponent(team_id)}` : ""
  return apiGet<unknown[]>(`/user/team-sheets${qs}`)
}

export async function getTeamSheet(sheet_id: string) {
  return apiGet<Record<string, unknown>>(`/dashboard/team-sheets/${sheet_id}`)
}

export async function ensureTeamSheet(body: {
  team_id: string
  name?: string
  round_id?: string
}) {
  return apiSend("/dashboard/team-sheets/ensure", "POST", body)
}

export async function syncTeamSheets(team_id: string) {
  return apiSend("/dashboard/team-sheets/sync", "POST", { team_id })
}

export async function patchTeamSheetField(
  sheet_id: string,
  field: "lineup" | "comforts" | "votes" | "marks" | "comments" | "scores" | "meta",
  value: unknown,
) {
  return apiSend(`/dashboard/team-sheets/${sheet_id}/field`, "PATCH", { field, value })
}

export async function getTeamSheetScores(sheet_id: string) {
  return apiGet<unknown[]>(`/dashboard/team-sheets/${sheet_id}/scores`)
}

/** Import scores from an osu! match URL/id into this team sheet. */
export async function importTeamSheetScores(
  sheet_id: string,
  body: { osuMatchId: string; replace?: boolean },
) {
  return apiSend<{
    games: number
    imported: number
    skipped: number
    osuMatchId: string
    osuMatchUrl: string | null
  }>(`/dashboard/team-sheets/${sheet_id}/import-osu-scores`, "POST", body)
}

export async function putTeamSheetLineup(sheet_id: string, body: unknown) {
  return apiSend(`/dashboard/team-sheets/${sheet_id}/lineups`, "PUT", body)
}

export async function putTeamSheetVote(sheet_id: string, body: unknown) {
  return apiSend(`/dashboard/team-sheets/${sheet_id}/votes`, "PUT", body)
}

export async function putTeamSheetMark(sheet_id: string, body: unknown) {
  return apiSend(`/dashboard/team-sheets/${sheet_id}/marks`, "PUT", body)
}

export async function putTeamSheetComment(sheet_id: string, body: unknown) {
  return apiSend(`/dashboard/team-sheets/${sheet_id}/comments`, "PUT", body)
}

export async function putTeamSheetComfort(sheet_id: string, body: unknown) {
  return apiSend(`/dashboard/team-sheets/${sheet_id}/comforts`, "PUT", body)
}

export async function generateLineup(sheet_id: string, body?: unknown) {
  return apiSend(`/dashboard/team-sheets/${sheet_id}/lineups/generate`, "POST", body ?? {})
}

export async function createSheetJoinLink(sheet_id: string) {
  return apiSend(`/dashboard/team-sheets/${sheet_id}/join-link`, "POST", {})
}

export async function getUserWorkspaceByTeam(team_id: string) {
  return apiGet<Record<string, unknown>>(
    `/user/team-workspaces?team_id=${encodeURIComponent(team_id)}`,
  )
}

export async function listMyWorkspaces(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/user/team-workspaces${qs}`)
}

export async function createStandaloneWorkspace(body: {
  name: string
  team_size?: number
  team_roster?: number
  win_condition?: string
  default_map_slots?: string[]
  qualifier_map_slots?: string[]
  invite_user_id?: string
}) {
  return apiSend<Record<string, unknown>>("/user/team-workspaces", "POST", body)
}

export async function ensureEditionTeamWorkspace(edition_id: string) {
  return apiSend<Record<string, unknown>>(
    "/user/team-workspaces/ensure-edition-team",
    "POST",
    { edition_id },
  )
}

export async function ensureWorkspace(body: { team_id: string; slug: string }) {
  return apiSend("/dashboard/team-workspaces/ensure", "POST", body)
}

export async function getWorkspace(workspace_id: string) {
  return apiGet<Record<string, unknown>>(`/user/team-workspaces/${workspace_id}`)
}

/** General workspace edit; settings are deep-merged on the server. */
export async function patchWorkspace(workspace_id: string, body: {
  slug?: string
  name?: string
  iconUrl?: string | null
  settings?: Record<string, unknown>
}) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}`, "PATCH", body)
}

export async function updateWorkspaceIcon(workspace_id: string, iconUrl: string | null) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/icon`, "PATCH", { iconUrl })
}

export async function uploadWorkspaceIcon(workspace_id: string, file: File) {
  const form = new FormData()
  form.append("file", file)
  return request<{ url: string; workspace: Record<string, unknown> }>(
    `/dashboard/team-workspaces/${workspace_id}/icon`,
    { method: "POST", body: form },
  )
}

export async function clearWorkspaceIcon(workspace_id: string) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/icon`, "DELETE")
}

/** Accept open-token invite; JWT supplies user_id on `/user` mount. */
export async function acceptWorkspaceOpenToken(token: string) {
  return apiSend("/user/team-workspaces/open-token/accept", "POST", { token })
}

export async function listWorkspaceInvites(workspace_id: string) {
  return apiGet<unknown[]>(`/dashboard/team-workspaces/${workspace_id}/invites`)
}

export async function createWorkspaceInvite(workspace_id: string, body: unknown) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/invites`, "POST", body)
}

export async function listWorkspaceRounds(workspace_id: string) {
  return apiGet<unknown[]>(`/dashboard/team-workspaces/${workspace_id}/rounds`)
}

export async function upsertWorkspaceRound(workspace_id: string, body: unknown) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/rounds`, "PATCH", body)
}

export async function deleteWorkspaceRound(workspace_id: string, round_id: string) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/rounds/${round_id}`, "DELETE")
}

export async function addWorkspaceRoundBeatmap(
  workspace_id: string,
  round_id: string,
  beatmap_id: string,
) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/rounds/${round_id}/beatmaps`, "POST", {
    beatmap_id,
  })
}

export async function bulkAddWorkspaceRoundBeatmaps(
  workspace_id: string,
  round_id: string,
  beatmap_ids: string[],
) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/round-beatmaps`, "POST", {
    round_id,
    beatmap_ids,
  })
}

export async function updateWorkspaceRoundBeatmap(
  workspace_id: string,
  round_id: string,
  beatmap_id: string,
  body: {
    notes?: string
    prep?: Record<string, unknown>
    title?: string
    slot?: string
    cover?: string
    artist?: string
    difficulty?: string
    rankingMetric?: "score" | "score_v2" | "accuracy" | "combo"
    enableFreeMod?: boolean
  },
) {
  return apiSend(
    `/dashboard/team-workspaces/${workspace_id}/rounds/${round_id}/beatmaps/${beatmap_id}`,
    "PATCH",
    body,
  )
}

export async function deleteWorkspaceRoundBeatmap(
  workspace_id: string,
  round_id: string,
  beatmap_id: string,
) {
  return apiSend(
    `/dashboard/team-workspaces/${workspace_id}/rounds/${round_id}/beatmaps/${beatmapIdPath(beatmap_id)}`,
    "DELETE",
  )
}

function beatmapIdPath(value: string) {
  return encodeURIComponent(value)
}

export async function patchWorkspacePrep(workspace_id: string, prep: Record<string, unknown>) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/prep`, "PATCH", { prep })
}

export async function linkWorkspaceEdition(workspace_id: string, edition_id: string) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/edition`, "PATCH", { edition_id })
}

export async function removeWorkspaceMember(workspace_id: string, user_id: string) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/members/remove`, "POST", { user_id })
}

export async function transferTeamCaptain(team_id: string, user_id: string) {
  return apiSend(`/dashboard/teams/${team_id}/captain`, "PATCH", { user_id })
}

export async function updateTeamIcon(team_id: string, iconUrl: string | null) {
  return apiSend(`/dashboard/teams/${team_id}/icon`, "PATCH", { iconUrl })
}

export async function getWorkspaceJoinLink(workspace_id: string) {
  return apiGet<Record<string, unknown> | null>(
    `/dashboard/team-workspaces/${workspace_id}/join-link`,
  )
}

export async function createWorkspaceJoinLink(workspace_id: string) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/join-link`, "POST", {})
}

export async function revokeWorkspaceJoinLink(workspace_id: string) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/join-link`, "DELETE")
}

export async function getWorkspaceSheet(workspace_id: string) {
  return apiGet<Record<string, unknown>>(`/dashboard/team-workspaces/${workspace_id}/sheet`)
}

export async function upsertWorkspaceSheet(workspace_id: string, body: unknown) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/sheet`, "PATCH", body)
}

export async function getMyAvailability(edition_id?: string) {
  const qs = edition_id ? `?edition_id=${encodeURIComponent(edition_id)}` : ""
  return apiGet(`/user/users/me/availability${qs}`)
}

export async function putMyAvailability(body: unknown) {
  return apiSend("/user/users/me/availability", "PUT", body)
}

export async function getMyAvailabilityCalendar(params: {
  edition_id?: string
  from: string
  to: string
  viewTimezone?: string
}) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null) as [string, string][],
  )
  return apiGet<{
    timezone?: string
    cells?: Array<{ viewKey: string; status: string }>
  }>(`/user/users/me/availability/calendar?${qs}`)
}

export async function upsertAvailabilityDayOverride(
  availability_id: string,
  date: string,
  slots: Array<{ startTime: string; endTime: string; status: string }>,
) {
  return apiSend(
    `/dashboard/availability/${availability_id}/date-overrides/${date}`,
    "PUT",
    { slots },
  )
}

export async function deleteAvailabilityDayOverride(
  availability_id: string,
  date: string,
) {
  return apiSend(
    `/dashboard/availability/${availability_id}/date-overrides/${date}`,
    "DELETE",
  )
}

export async function getTeamAvailabilityCalendar(
  team_id: string,
  params: { from: string; to: string; viewTimezone?: string },
) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null) as [string, string][],
  )
  return apiGet<{
    cells?: Array<{ viewKey: string; color?: string; players?: unknown[] }>
  }>(`/user/teams/${team_id}/availability-calendar?${qs}`)
}

export async function listScheduleRequests(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/dashboard/schedule-requests${qs}`)
}

export async function listUserScheduleRequests(edition_id: string) {
  return apiGet<unknown[]>(
    `/user/schedule-requests?edition_id=${encodeURIComponent(edition_id)}`,
  )
}

export async function createScheduleRequest(body: unknown) {
  return apiSend("/dashboard/schedule-requests", "POST", body)
}

export async function createUserScheduleRequest(body: unknown) {
  return apiSend("/user/schedule-requests", "POST", body)
}

export async function joinQualifierLobby(
  edition_id: string,
  lobby_id: string,
  body?: { team_id?: string | number },
) {
  return apiSend(
    `/user/editions/${encodeURIComponent(edition_id)}/qualifier-lobbies/${encodeURIComponent(lobby_id)}/join`,
    "POST",
    body ?? {},
  )
}

export async function switchQualifierLobby(
  edition_id: string,
  lobby_id: string,
  body?: { team_id?: string | number; from_lobby_id?: string | number },
) {
  return apiSend(
    `/user/editions/${encodeURIComponent(edition_id)}/qualifier-lobbies/${encodeURIComponent(lobby_id)}/switch`,
    "POST",
    body ?? {},
  )
}

export async function peerAcceptUserScheduleRequest(id: string, body: unknown = {}) {
  return apiSend(`/user/schedule-requests/${encodeURIComponent(id)}/peer-accept`, "POST", body)
}

export async function approveScheduleRequest(id: number) {
  return apiSend(`/dashboard/schedule-requests/${id}/approve`, "POST", {})
}

export async function rejectScheduleRequest(id: number, reason?: string) {
  return apiSend(`/dashboard/schedule-requests/${id}/reject`, "POST", {
    resolution: reason?.trim() ? { reason: reason.trim() } : {},
  })
}
