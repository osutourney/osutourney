import type { ScreeningAppealMessage, SitePageDto } from "@osutourney/contracts"
import { apiGet, apiSend, request } from "@/lib/api"
import type { SitePricingCatalog } from "./pricing-types"

export type TournamentCard = {
  id: string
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

export async function searchTournaments(name = "", page = 1, limit = 24) {
  return apiSend<Paginated<TournamentCard>>("/site/tournaments/search", "POST", {
    name: name.trim() || undefined,
    page,
    limit,
  })
}

export async function getTournamentCards(body: {
  tournament_ids?: string[]
  edition_ids?: string[]
}) {
  return apiSend<TournamentCard[]>("/site/tournament-cards", "POST", {
    tournament_ids: body.tournament_ids ?? [],
    edition_ids: body.edition_ids ?? [],
  })
}

/** Public tournament summary via cards (no GET /site/tournaments/:id). */
export async function getSiteTournament(tournament_id: string) {
  const cards = await getTournamentCards({ tournament_ids: [tournament_id] })
  const card = Array.isArray(cards) ? cards[0] : undefined
  if (card) return card as Record<string, unknown>
  return { id: tournament_id, name: "Tournament" } as Record<string, unknown>
}

/** Published BBCode pages of an edition: custom pages feed the nav, view sheets override static views. */
export async function listSiteEditionPages(edition_id: string) {
  return apiGet<SitePageDto[]>(`/site/editions/${edition_id}/pages`)
}

export async function getSiteEdition(edition_id: string) {
  return apiGet<Record<string, unknown>>(`/site/editions/${edition_id}`)
}

export type EditionMeResponse = {
  player: Record<string, unknown> | null
  team: Record<string, unknown> | null
  isCaptain: boolean
  isEditor: boolean
  teammates: Record<string, unknown>[]
}

export async function getMeInEdition(edition_id: string) {
  return apiGet<EditionMeResponse>(`/user/editions/${encodeURIComponent(edition_id)}/me`)
}

/**
 * Player self-registration. Also used for "free agent" (a player without a team);
 * `teamId` is only sent when joining an existing team.
 */
export async function registerAsPlayer(edition_id: string, body: { teamId?: string } = {}) {
  return apiSend<Record<string, unknown>>(
    `/user/editions/${encodeURIComponent(edition_id)}/register`,
    "POST",
    body,
  )
}

/** Create a team (player-formed editions); the caller becomes captain. */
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

/** The signed-in player's screening and appeal thread for an edition (`null` when none). */
export async function getMyScreening(edition_id: string) {
  return apiGet<{ screening: MyScreening | null }>(
    `/user/editions/${encodeURIComponent(edition_id)}/screening`,
  )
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

export async function listSiteEditions(tournamentId: number) {
  return apiGet<unknown[]>(`/site/editions?tournamentId=${encodeURIComponent(tournamentId)}`)
}

/** Editions of one tournament (public hub list used by the unified portal sidebar). */
export async function getSiteEditions(tournamentId: string | number) {
  return apiGet<Record<string, unknown>[]>(
    `/site/editions?tournamentId=${encodeURIComponent(String(tournamentId))}`,
  )
}

export async function getSiteContributors(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/site/contributors${qs}`)
}

export async function getSitePricing() {
  return apiGet<SitePricingCatalog>("/site/pricing")
}

export async function getSiteCompetition(
  edition_id: string,
  resource: "rounds" | "lobbies" | "matches",
  params?: Record<string, string>,
) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/site/competition/editions/${edition_id}/${resource}${qs}`)
}

export async function getSiteMatch(match_id: string) {
  return apiGet<Record<string, unknown>>(
    `/site/competition/matches/${encodeURIComponent(match_id)}`,
  )
}

export async function getSiteMatchTeamScores(match_id: string) {
  return apiGet<unknown[]>(
    `/site/competition/matches/${encodeURIComponent(match_id)}/team-scores`,
  )
}

export async function getSiteMatchScores(match_id: string) {
  return apiGet<unknown[]>(
    `/site/competition/matches/${encodeURIComponent(match_id)}/match-scores`,
  )
}

export async function getSiteBracketsByDivision(divisionId: number) {
  return apiGet<unknown[]>(
    `/site/competition/divisions/${encodeURIComponent(divisionId)}/brackets`,
  )
}

export async function getSiteBracket(bracketId: number) {
  return apiGet<Record<string, unknown>>(
    `/site/competition/brackets/${encodeURIComponent(bracketId)}`,
  )
}

export async function getSiteBracketNodes(bracketId: number) {
  return apiGet<unknown[]>(
    `/site/competition/brackets/${encodeURIComponent(bracketId)}/nodes`,
  )
}

function statsRoundQuery(roundId?: string | number) {
  return roundId != null && roundId !== ""
    ? `?round=${encodeURIComponent(String(roundId))}`
    : ""
}

/** Round stats metadata for the viewer: `visible` + `statsVisibility` (`private` | `public`). */
export type SiteStatsRound = {
  id: number | string
  name?: string | null
  index?: number | null
  statsVisibility?: "private" | "public" | string
  visible?: boolean
  startsAt?: string | null
  endsAt?: string | null
}

export async function getSiteStatsRounds(edition_id: string | number) {
  return apiGet<SiteStatsRound[]>(`/site/stats/editions/${edition_id}/rounds`)
}

export type SiteMvpStanding = {
  round_id?: number | string
  rank: number
  player_id: number | string
  team_id?: number | string | null
  avgScore: number
  accuracy?: number | null
  mapsPlayed?: number
  username?: string | null
  team_name?: string | null
}

export type SiteMvpRound = {
  round_id: number | string
  round_name?: string | null
  round_index?: number | null
  stats_visibility?: string
  week_label?: string | null
  standings: SiteMvpStanding[]
}

export type SiteStatsMvp = { edition_id?: number | string; rounds: SiteMvpRound[] }

/** Top players per visible round (avg score → accuracy → maps played). */
export async function getSiteStatsMvp(
  edition_id: string | number,
  roundId?: string | number,
) {
  return apiGet<SiteStatsMvp>(
    `/site/stats/editions/${edition_id}/mvp${statsRoundQuery(roundId)}`,
  )
}

export async function getSiteStatsOverview(
  edition_id: string | number,
  roundId?: string | number,
) {
  return apiGet<Record<string, unknown>>(
    `/site/stats/editions/${edition_id}/overview${statsRoundQuery(roundId)}`,
  )
}

export async function getSiteStatsLeaderboard(
  edition_id: string | number,
  roundId?: string | number,
) {
  return apiGet(
    `/site/stats/editions/${edition_id}/leaderboard${statsRoundQuery(roundId)}`,
  )
}

export async function getSiteStatsH2H(params: { teamA: string; teamB: string }) {
  const qs = new URLSearchParams(params)
  return apiGet(`/site/stats/h2h?${qs}`)
}

export async function getSiteStatsMappoolPicks(
  edition_id: string | number,
  roundId?: string | number,
) {
  return apiGet(
    `/site/stats/editions/${edition_id}/mappool-picks${statsRoundQuery(roundId)}`,
  )
}

export async function getRevealPresent(token: string) {
  return apiGet<Record<string, unknown>>(`/site/reveals/present/${token}`)
}

export async function getRefereeReleases() {
  return apiGet<unknown>("/referee/releases")
}

export async function getBotCommands(lang = "en") {
  return apiGet<{ groups?: unknown[]; notes?: string[] }>(
    `/bot-commands?lang=${encodeURIComponent(lang)}`,
  )
}

export async function getEditionFreeAgents(edition_id: string, params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/site/editions/${edition_id}/free-agents${qs}`)
}

export async function listSiteEditionTeams(edition_id: string, params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/site/editions/${edition_id}/teams${qs}`)
}

export async function listSiteEditionPlayers(edition_id: string, params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/site/editions/${edition_id}/players${qs}`)
}

export async function listSiteEditionStaff(edition_id: string, params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/site/editions/${edition_id}/staff${qs}`)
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
  return apiGet<unknown>(`/site/editions/${edition_id}/mappools${suffix}`)
}

export type SiteBundle = {
  edition_id: number
  sources: string[]
  rounds?: unknown[]
  matches?: unknown[]
  teams?: unknown[]
  staff?: unknown[]
  ladderBoard?: unknown
  mappools?: unknown[]
  lobbies?: unknown[]
}

/** View REST: portal home / embeds in one request (includes mappool beatmaps). */
export async function getSiteBundle(
  edition_id: string,
  options: { sources?: string[]; divisionId?: string | number } = {},
) {
  const qs = new URLSearchParams()
  if (options.sources?.length) qs.set("sources", options.sources.join(","))
  if (options.divisionId != null && options.divisionId !== "") {
    qs.set("divisionId", String(options.divisionId))
  }
  const suffix = qs.size ? `?${qs}` : ""
  return apiGet<SiteBundle>(
    `/site/editions/${encodeURIComponent(edition_id)}/site-bundle${suffix}`,
  )
}

export type SiteBracketsBundle = {
  edition_id: number
  rounds: unknown[]
  teams: unknown[]
  matches: unknown[]
  brackets: unknown[]
  nodesByBracketId: Record<string, unknown[]>
}

export async function getSiteBracketsBundle(edition_id: string) {
  return apiGet<SiteBracketsBundle>(
    `/site/competition/editions/${encodeURIComponent(edition_id)}/brackets-bundle`,
  )
}

export type SiteStatsBundle = {
  edition_id: number
  round_id: number | null
  rounds: SiteStatsRound[]
  overview: Record<string, unknown>
  leaderboard: unknown
  picks: unknown
  mvp: SiteStatsMvp
}

export async function getSiteStatsBundle(
  edition_id: string | number,
  roundId?: string | number,
) {
  return apiGet<SiteStatsBundle>(
    `/site/stats/editions/${edition_id}/stats-bundle${statsRoundQuery(roundId)}`,
  )
}

export async function getSiteTeam(team_id: string) {
  return apiGet<Record<string, unknown>>(`/site/teams/${team_id}`)
}

export async function getSitePlayer(player_id: string) {
  return apiGet<Record<string, unknown>>(`/site/players/${player_id}`)
}

export async function getSiteMappool(mappool_id: string) {
  return apiGet<Record<string, unknown>>(`/site/mappools/${mappool_id}`)
}

export async function listSiteMappoolBeatmaps(mappool_id: string, params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/site/mappools/${mappool_id}/beatmaps${qs}`)
}

export async function getSiteTournamentDivisions(tournament_id: string) {
  return apiGet<unknown[]>(`/site/tournaments/${tournament_id}/divisions`)
}

export async function getSiteLadderBoard(edition_id: string) {
  return apiGet<Record<string, unknown>>(`/site/editions/${edition_id}/ladder-board`)
}

export async function getStagingStatus() {
  return apiGet<{ enabled?: boolean; allowed?: boolean }>("/staging-access/status")
}

export async function getStagingMe() {
  return apiGet<Record<string, unknown>>("/staging-access/me")
}

export async function getHealth() {
  return apiGet<Record<string, unknown>>("/health")
}
