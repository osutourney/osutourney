import { toEntityId } from "@/lib/public-id"
import type { RoundView } from '@osutourney/contracts/competition-views';
import type { ContributorView, StagingSelfView } from '@osutourney/contracts/read-views';
import type {
  EditionDetailView,
  EditionListItemView,
  MappoolDetailView,
  MappoolListItemView,
} from '@osutourney/contracts/entity-views';
import type { InviteResponse } from '@osutourney/contracts';
import type { ScreeningAppealMessage } from '@osutourney/contracts/screening-appeal';
import type { SitePageDto } from '@osutourney/contracts/site-pages';
import { apiGet, apiSend, request } from "@/lib/api"

/** List endpoints answer with a page when asked for one. */
type Paged<T> = { items: T[] }

export type TournamentCard = {
  id: string | number
  name?: string
  slug?: string
  description?: string
  coverUrl?: string | null
  /** Editions the tournament has (grouped count from `buildTournamentCards`). */
  edition_count?: number
  [key: string]: unknown
}

export type Paginated<T> = {
  items: T[]
  meta?: { page?: number; limit?: number; total?: number }
}

export async function getTournamentCards(body: {
  tournament_ids?: string[]
  edition_ids?: string[]
}) {
  return apiSend<TournamentCard[]>("/site/tournament-cards", "POST", {
    tournament_ids: (body.tournament_ids ?? []).map(toEntityId),
    edition_ids: (body.edition_ids ?? []).map(toEntityId),
  })
}

/** Published BBCode pages of an edition: custom pages feed the nav, view sheets override static views. */
export async function listSiteEditionPages(edition_id: string) {
  return apiGet<SitePageDto[]>(`/site/editions/${edition_id}/pages`)
}

export async function getSiteEdition(edition_id: string) {
  return apiGet<EditionDetailView>(`/site/editions/${edition_id}`)
}

/**
 * Player self-registration. Also used for "free agent" (a player without a team);
 * `teamId` is only sent when joining an existing team.
 */
export async function registerAsPlayer(edition_id: string, body: { teamId?: string } = {}) {
  return apiSend<Record<string, unknown>>(
    `/user/editions/${encodeURIComponent(edition_id)}/register`,
    "POST",
    { teamId: body.teamId ? toEntityId(body.teamId) : undefined },
  )
}

/** Captain invites one player by osu! id or username. */
export async function inviteTeamPlayer(edition_id: string, member: string) {
  return apiSend<Record<string, unknown>>(
    `/user/editions/${encodeURIComponent(edition_id)}/invites`,
    "POST",
    { member },
  )
}

/** A free agent asks the captain of a team to take them. */
export async function requestToJoinTeam(edition_id: string, team_id: string) {
  return apiSend<Record<string, unknown>>(
    `/user/editions/${encodeURIComponent(edition_id)}/teams/${encodeURIComponent(team_id)}/join-requests`,
    "POST",
    {},
  )
}

/** Answers a pending invite or join request, or takes back the one the captain sent. */
export async function respondTeamInvite(invite_id: string, response: InviteResponse) {
  return apiSend<Record<string, unknown>>(
    `/user/team-invites/${encodeURIComponent(invite_id)}/${response}`,
    "POST",
    {},
  )
}

/** Create a team (player-formed editions); the caller becomes captain and the members get invites. */
export async function createEditionTeamAsPlayer(
  edition_id: string,
  body: {
    name: string
    logoUrl?: string | null
    icon?: string | null
    banner?: string | null
    memberNames?: string[]
    memberOsuIds?: string[]
  },
) {
  return apiSend<Record<string, unknown>>(
    `/user/editions/${encodeURIComponent(edition_id)}/teams`,
    "POST",
    body,
  )
}

export async function uploadTeamIcon(team_id: string, file: File) {
  const form = new FormData()
  form.append("file", file)
  return request<{ url: string; team: Record<string, unknown> }>(
    `/dashboard/teams/${encodeURIComponent(team_id)}/icon`,
    { method: "POST", body: form },
  )
}

export async function uploadTeamBanner(team_id: string, file: File) {
  const form = new FormData()
  form.append("file", file)
  return request<{ url: string; team: Record<string, unknown> }>(
    `/dashboard/teams/${encodeURIComponent(team_id)}/banner`,
    { method: "POST", body: form },
  )
}

export type MyScreening = {
  id: number
  status: string
  appealable: boolean
  appealStatus: string | null
  canAppeal: boolean
  /** `false` once the edition started: appeals can no longer be filed or decided. */
  appealsOpen: boolean
  messages: ScreeningAppealMessage[]
}

/** Multipart appeal: message + up to `APPEAL_MAX_FILES` evidence files. */
export async function submitMyAppeal(edition_id: string, message: string, files: File[]) {
  const form = new FormData()
  form.append("message", message)
  for (const file of files) form.append("files", file)
  return request<{ screening: MyScreening }>(
    `/user/editions/${encodeURIComponent(edition_id)}/screening/appeals`,
    { method: "POST", body: form },
  )
}

/** Editions of one tournament (public hub list used by the unified portal sidebar). */
export async function getSiteEditions(tournamentId: string | number) {
  return apiGet<EditionListItemView[]>(
    `/site/editions?tournamentId=${encodeURIComponent(String(tournamentId))}`,
  )
}

export async function getSiteContributors(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<ContributorView[] | Paged<ContributorView>>(`/site/contributors${qs}`)
}

export async function getSiteCompetition(
  edition_id: string,
  resource: "rounds" | "lobbies" | "matches",
  params?: Record<string, string>,
) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<RoundView[] | Paged<RoundView>>(`/site/competition/editions/${edition_id}/${resource}${qs}`)
}

export async function listSiteEditionMappools(
  edition_id: string,
  options: { includeBeatmaps?: boolean } & Record<string, string | boolean | undefined> = {},
) {
  const qs = new URLSearchParams()
  if (options.includeBeatmaps) qs.set("includeBeatmaps", "1")
  for (const [key, value] of Object.entries(options)) {
    if (key === "includeBeatmaps" || value == null || value === false) continue
    qs.set(key, String(value))
  }
  const suffix = qs.toString() ? `?${qs}` : ""
  return apiGet<MappoolListItemView[] | Paged<MappoolListItemView>>(`/site/editions/${edition_id}/mappools${suffix}`)
}

export async function getSiteMappool(mappool_id: string) {
  return apiGet<MappoolDetailView>(`/site/mappools/${mappool_id}`)
}

export async function getStagingStatus() {
  return apiGet<{ enabled?: boolean; allowed?: boolean }>("/staging-access/status")
}

export async function getStagingMe() {
  return apiGet<StagingSelfView>("/staging-access/me")
}
