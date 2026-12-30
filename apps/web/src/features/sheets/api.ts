import { toEntityId } from "@/lib/public-id"
import type { AvailabilityCalendarView, SiteBundleView } from '@osutourney/contracts/read-views';
import type {
  AvailabilityView,
  ScheduleRequestView,
  TeamInviteView,
  TeamSheetView,
  TeamWorkspaceDetailView,
  TeamWorkspaceView,
  WorkspaceJoinLinkView,
} from '@osutourney/contracts/read-views';
import { openQualifierLobbies } from "@/lib/qualifier-lobbies"
import type { AddWorkspaceOsuBeatmapDto } from '@osutourney/contracts/features';
import { apiGet, apiSend, request } from "@/lib/api"

/** List endpoints answer with a page when asked for one. */
type Paged<T> = { items: T[] }

export async function getTeamSheet(sheet_id: string) {
  return apiGet<TeamSheetView>(`/dashboard/team-sheets/${sheet_id}`)
}

export async function patchTeamSheetField(
  sheet_id: string,
  field: "lineup" | "comforts" | "votes" | "marks" | "comments" | "scores" | "meta",
  value: unknown,
) {
  return apiSend(`/dashboard/team-sheets/${sheet_id}/field`, "PATCH", { field, value })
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
  return apiSend<unknown[]>(`/dashboard/team-sheets/${sheet_id}/lineups/generate`, "POST", body ?? {})
}

export async function getUserWorkspaceByTeam(team_id: string) {
  return apiGet<TeamWorkspaceDetailView>(
    `/user/team-workspaces?team_id=${encodeURIComponent(team_id)}`,
  )
}

export async function listMyWorkspaces(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<TeamWorkspaceView[] | Paged<TeamWorkspaceView>>(`/user/team-workspaces${qs}`)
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
  return apiSend<Record<string, unknown>>("/user/team-workspaces", "POST", {
    ...body,
    invite_user_id: body.invite_user_id ? toEntityId(body.invite_user_id) : undefined,
  })
}

export async function ensureEditionTeamWorkspace(edition_id: string) {
  return apiSend<Record<string, unknown>>(
    "/user/team-workspaces/ensure-edition-team",
    "POST",
    { edition_id: toEntityId(edition_id) },
  )
}

export async function getWorkspace(workspace_id: string) {
  return apiGet<TeamWorkspaceDetailView>(`/user/team-workspaces/${workspace_id}`)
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

/** Answer a personal invite; the API only takes the signed-in user's own. */
export async function answerWorkspaceInvite(workspace_id: string, user_id: string, answer: "accept" | "decline") {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/invites/${answer}`, "POST", { user_id: toEntityId(user_id) })
}

export async function listWorkspaceInvites(workspace_id: string) {
  return apiGet<TeamInviteView[]>(`/dashboard/team-workspaces/${workspace_id}/invites`)
}

export async function createWorkspaceInvite(workspace_id: string, body: unknown) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/invites`, "POST", body)
}

export async function upsertWorkspaceRound(workspace_id: string, body: unknown) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/rounds`, "PATCH", body)
}

export async function deleteWorkspaceRound(workspace_id: string, round_id: string) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/rounds/${round_id}`, "DELETE")
}

export async function bulkAddWorkspaceRoundBeatmaps(
  workspace_id: string,
  round_id: string,
  beatmap_ids: string[],
) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/round-beatmaps`, "POST", {
    round_id: toEntityId(round_id),
    beatmap_ids: beatmap_ids.map(toEntityId),
  })
}

/** Independent sheets only: a map by its osu! id, new or in the place of another. */
export async function addWorkspaceOsuBeatmap(
  workspace_id: string,
  round_id: string,
  body: AddWorkspaceOsuBeatmapDto,
) {
  return apiSend(
    `/dashboard/team-workspaces/${workspace_id}/rounds/${round_id}/osu-beatmaps`,
    "POST",
    body,
  )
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

export async function removeWorkspaceMember(workspace_id: string, user_id: string) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/members/remove`, "POST", { user_id: toEntityId(user_id) })
}

export async function setTeamSheetEditor(team_id: string, user_id: string, editor: boolean) {
  return apiSend<Record<string, unknown>>(`/dashboard/teams/${encodeURIComponent(team_id)}/editors`, "PATCH", {
    user_id: toEntityId(user_id),
    editor,
  })
}

export async function transferTeamCaptain(team_id: string, user_id: string) {
  return apiSend(`/dashboard/teams/${team_id}/captain`, "PATCH", { user_id: toEntityId(user_id) })
}

export async function getWorkspaceJoinLink(workspace_id: string) {
  return apiGet<WorkspaceJoinLinkView | null>(
    `/dashboard/team-workspaces/${workspace_id}/join-link`,
  )
}

export async function createWorkspaceJoinLink(workspace_id: string) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/join-link`, "POST", {})
}

export async function revokeWorkspaceJoinLink(workspace_id: string) {
  return apiSend(`/dashboard/team-workspaces/${workspace_id}/join-link`, "DELETE")
}

export async function getMyAvailability(edition_id?: string) {
  const qs = edition_id ? `?edition_id=${encodeURIComponent(edition_id)}` : ""
  return apiGet<AvailabilityView[]>(`/user/users/me/availability${qs}`)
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
    `/user/users/me/availability/${availability_id}/date-overrides/${date}`,
    "PUT",
    { slots },
  )
}

export async function deleteAvailabilityDayOverride(
  availability_id: string,
  date: string,
) {
  return apiSend(
    `/user/users/me/availability/${availability_id}/date-overrides/${date}`,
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
  return apiGet<AvailabilityCalendarView>(`/user/teams/${team_id}/availability-calendar?${qs}`)
}

export async function listScheduleRequests(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<ScheduleRequestView[] | Paged<ScheduleRequestView>>(`/dashboard/schedule-requests${qs}`)
}

export async function listUserScheduleRequests(edition_id: string) {
  return apiGet<ScheduleRequestView[]>(
    `/user/schedule-requests?edition_id=${encodeURIComponent(edition_id)}`,
  )
}

/** Qualifier lobbies of the public site that teams can still join. */
export async function listOpenQualifierLobbies(edition_id: string): Promise<Record<string, unknown>[]> {
  const bundle = await apiGet<SiteBundleView>(
    `/site/editions/${encodeURIComponent(edition_id)}/site-bundle?sources=lobbies,rounds`,
  )
  return openQualifierLobbies(bundle.lobbies ?? [], bundle.rounds ?? [])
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
    { team_id: body?.team_id ? toEntityId(body.team_id) : undefined },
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
    {
      team_id: body?.team_id ? toEntityId(body.team_id) : undefined,
      from_lobby_id: body?.from_lobby_id ? toEntityId(body.from_lobby_id) : undefined,
    },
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
