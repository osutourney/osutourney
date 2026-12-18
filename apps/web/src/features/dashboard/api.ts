import type { StaffAccess } from "@osutourney/contracts"
import { apiGet, apiSend, request } from "@/lib/api"

export async function listDashboardTournaments(params?: {
  guildId?: string
  [key: string]: string | undefined
}) {
  const qs = new URLSearchParams()
  if (params?.guildId) qs.set("guildId", params.guildId)
  for (const [k, v] of Object.entries(params ?? {})) {
    if (k === "guildId" || v == null) continue
    qs.set(k, v)
  }
  const suffix = qs.toString() ? `?${qs}` : ""
  return apiGet<unknown>(`/dashboard/tournaments${suffix}`)
}

/** Tournaments where the signed-in user is staff and/or a player (includes drafts). */
export async function listMyTournaments(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/dashboard/my-tournaments${qs}`)
}

export type MyTeamCard = {
  id: number
  name: string
  logo_url: string | null
  tournament_id: number
  tournament_name: string
  edition_id: number
  edition_name: string
  status: string
  gamemode: string | null
  team_size: number | null
  min_rank: number | null
  max_rank: number | null
  is_captain: boolean
}

/** Competition teams the signed-in user plays on, across tournaments. */
export async function listMyTeams(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<MyTeamCard[] | { items: MyTeamCard[]; meta: Record<string, unknown> }>(`/dashboard/my-teams${qs}`)
}

export async function getTournament(tournament_id: string) {
  return apiGet<Record<string, unknown>>(`/dashboard/tournaments/${tournament_id}`)
}

export async function createTournament(body: unknown) {
  return apiSend<Record<string, unknown>>("/dashboard/tournaments", "POST", body)
}

export async function patchTournament(tournament_id: string, body: unknown) {
  return apiSend<Record<string, unknown>>(
    `/dashboard/tournaments/${tournament_id}`,
    "PATCH",
    body,
  )
}

export async function listEditions(tournamentId?: string, params?: Record<string, string>) {
  const qs = new URLSearchParams(params)
  if (tournamentId) qs.set("tournamentId", tournamentId)
  const suffix = qs.toString() ? `?${qs}` : ""
  return apiGet<unknown>(`/dashboard/editions${suffix}`)
}

export async function getEdition(edition_id: string, includeDrafts = true) {
  const qs = includeDrafts ? "?includeDrafts=true" : ""
  return apiGet<Record<string, unknown>>(`/dashboard/editions/${edition_id}${qs}`)
}

export async function createEdition(body: unknown) {
  return apiSend<Record<string, unknown>>("/dashboard/editions", "POST", body)
}

export async function patchEdition(edition_id: string, body: unknown) {
  return apiSend<Record<string, unknown>>(`/dashboard/editions/${edition_id}`, "PATCH", body)
}

export async function patchEditionStatus(
  edition_id: string,
  status:
    | "draft"
    | "registration"
    | "screening"
    | "assignment"
    | "active"
    | "completed"
    | "archived",
) {
  return apiSend<Record<string, unknown>>(`/dashboard/editions/${edition_id}/status`, "PATCH", {
    status,
  })
}

export async function patchEditionMatchRules(edition_id: string, rules: unknown) {
  return apiSend<Record<string, unknown>>(
    `/dashboard/editions/${edition_id}/match-rules`,
    "PATCH",
    rules,
  )
}

export async function getEditionStructure(edition_id: string) {
  return apiGet<Record<string, unknown>>(`/dashboard/editions/${edition_id}/structure`)
}

export async function patchEditionStructure(
  edition_id: string,
  structure: Record<string, unknown>,
) {
  return apiSend<Record<string, unknown>>(
    `/dashboard/editions/${edition_id}/structure`,
    "PATCH",
    { structure },
  )
}

export type EditionIrcConfig = {
  /** @deprecated Edition-wide flag; autoref is enabled per lobby. */
  enabled: boolean
  username: string
  accountKey: string
  host: string
  port: number
  testStatus: "unverified" | "ok" | "failed"
  testedAt?: string
  lastError?: string
  hasPassword: true
  playersCanEnableAutoreferee: boolean
}

export async function getEditionIrcConfig(edition_id: string) {
  return apiGet<EditionIrcConfig | null>(`/dashboard/editions/${edition_id}/irc`)
}

export async function patchEditionIrcConfig(edition_id: string, config: {
  username: string
  password?: string
  host?: string
  port?: number
  playersCanEnableAutoreferee?: boolean
}) {
  return apiSend<EditionIrcConfig>(`/dashboard/editions/${edition_id}/irc`, "PATCH", config)
}

export async function testEditionIrc(edition_id: string) {
  return apiSend<{ queued: true; event_id: string }>(`/dashboard/editions/${edition_id}/irc/test`, "POST", {})
}

export async function deleteEdition(edition_id: string) {
  return apiSend(`/dashboard/editions/${edition_id}`, "DELETE")
}

export async function getEditionPortal(edition_id: string) {
  return apiGet<Record<string, unknown>>(`/dashboard/editions/${edition_id}/portal`)
}

export async function patchEditionPortal(edition_id: string, portal: unknown) {
  return apiSend<Record<string, unknown>>(
    `/dashboard/editions/${edition_id}/portal`,
    "PATCH",
    { portal },
  )
}

export async function getTournamentPortal(tournament_id: string) {
  return apiGet<Record<string, unknown>>(`/dashboard/tournaments/${tournament_id}/portal`)
}

export async function patchTournamentPortal(tournament_id: string, portal: unknown) {
  return apiSend<Record<string, unknown>>(
    `/dashboard/tournaments/${tournament_id}/portal`,
    "PATCH",
    { portal },
  )
}

export async function patchEditionTheme(edition_id: string, theme: unknown) {
  return apiSend<Record<string, unknown>>(
    `/dashboard/editions/${edition_id}/theme`,
    "PATCH",
    { theme },
  )
}

export async function listPlayers(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/dashboard/players${qs}`)
}

export async function patchPlayer(player_id: string, body: unknown) {
  return apiSend(`/dashboard/players/${player_id}`, "PATCH", body)
}

export async function getPlayer(player_id: string) {
  return apiGet<Record<string, unknown>>(`/dashboard/players/${player_id}`)
}

export async function patchPlayerStatus(player_id: string, status: string) {
  return apiSend(`/dashboard/players/${player_id}/status`, "PATCH", { status })
}

export async function assignPlayerTeam(
  player_id: string,
  body: { team_id: string; isReserve?: boolean },
) {
  return apiSend(`/dashboard/players/${player_id}/assign-team`, "POST", body)
}

export async function refreshPlayerOsu(player_id: string) {
  return apiSend(`/dashboard/players/${player_id}/refresh-osu`, "POST", {})
}

export async function releasePlayer(player_id: string) {
  return apiSend(`/dashboard/players/${player_id}/release`, "POST", {})
}

export async function listTeams(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/dashboard/teams${qs}`)
}

export async function createTeam(body: {
  edition_id: string
  name: string
  captain_id?: string | null
}) {
  return apiSend("/dashboard/teams", "POST", body)
}

export async function getTeam(team_id: string) {
  return apiGet<Record<string, unknown>>(`/dashboard/teams/${team_id}`)
}

export async function patchTeam(team_id: string, body: unknown) {
  return apiSend(`/dashboard/teams/${team_id}`, "PATCH", body)
}

export async function deleteTeam(team_id: string) {
  return apiSend(`/dashboard/teams/${team_id}`, "DELETE")
}

export async function balanceFreeAgents(body: {
  edition_id: string
  include_existing_teams?: boolean
}) {
  return apiSend<{
    teams_created: number
    players_assigned: number
    remaining: number
    teamsCreated?: number
    playersAssigned?: number
  }>("/dashboard/teams/balance-free-agents", "POST", body)
}

export async function repairRoster(body: { edition_id: string }) {
  return apiSend("/dashboard/rosters/repair", "POST", body)
}

export async function transferPlayer(body: {
  player_id: string
  to_team_id: string
  as_reserve?: boolean
}) {
  return apiSend("/dashboard/rosters/transfer", "POST", body)
}

export async function listStaff(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/dashboard/staff-members${qs}`)
}

export async function createStaffMember(body: unknown) {
  return apiSend("/dashboard/staff-members", "POST", body)
}

export async function patchStaffStatus(staff_id: string, active: boolean) {
  return apiSend(`/dashboard/staff-members/${staff_id}/status`, "PATCH", { active })
}

export async function updateStaffMember(staff_id: string, body: unknown) {
  return apiSend(`/dashboard/staff-members/${staff_id}`, "PATCH", body)
}

export async function approveStaffMember(staff_id: string) {
  return apiSend(`/dashboard/staff-members/${staff_id}/approve`, "POST", {})
}

export async function rejectStaffMember(staff_id: string) {
  return apiSend(`/dashboard/staff-members/${staff_id}/reject`, "POST", {})
}

export async function applyStaffMember(edition_id: string, roles: string[]) {
  return apiSend(`/user/editions/${edition_id}/staff/apply`, "POST", { roles })
}

export async function listTeamInvites(team_id: string) {
  return apiGet<unknown[]>(`/dashboard/team-invites?team_id=${encodeURIComponent(team_id)}`)
}

export async function createTeamInvite(body: unknown) {
  return apiSend("/dashboard/team-invites", "POST", body)
}

export async function acceptTeamInvite(invite_id: string, user_id: string) {
  return apiSend(`/dashboard/team-invites/${invite_id}/accept`, "POST", { user_id })
}

export async function rejectTeamInvite(invite_id: string, user_id: string) {
  return apiSend(`/dashboard/team-invites/${invite_id}/reject`, "POST", { user_id })
}

export async function cancelTeamInvite(invite_id: string) {
  return apiSend(`/dashboard/team-invites/${invite_id}/cancel`, "POST", {})
}

export async function listScreenings(edition_id: string, params?: Record<string, string>) {
  const qs = new URLSearchParams({ edition_id, ...(params ?? {}) })
  return apiGet<unknown>(`/dashboard/screenings?${qs}`)
}

export async function listScreeningQueue(edition_id: string, params: Record<string, string>) {
  const qs = new URLSearchParams({ edition_id, ...params })
  return apiGet<unknown>(`/dashboard/screenings/queue?${qs}`)
}

export async function createScreening(body: {
  edition_id: string
  player_id: string
  reviewer_id?: string
  status?: string
  result?: string
  notes?: string
  appealable?: boolean
}) {
  return apiSend("/dashboard/screenings", "POST", body)
}

export async function finalizeScreening(
  screening_id: string,
  body: {
    status: "approved" | "rejected"
    reviewer_id?: string
    result?: Record<string, unknown> | string
    notes?: string
    appealable?: boolean
  },
) {
  return apiSend(`/dashboard/screenings/${screening_id}/finalize`, "POST", body)
}

/** Enqueue worker job to auto-approve eligibility passers. Poll with getJobRun. */
export async function enqueueAutoApproveScreenings(edition_id: string) {
  return apiSend<{
    id: number | string
    status: string
    output?: {
      total?: number
      done?: number
      approved?: number
      skipped?: number
      failed?: number
    } | null
  }>(`/dashboard/editions/${edition_id}/screenings/auto-approve`, "POST", {})
}

export async function getJobRun(job_run_id: string, edition_id?: string) {
  const qs = edition_id ? `?edition_id=${encodeURIComponent(edition_id)}` : ""
  return apiGet<{
    id: number | string
    status: string
    error?: string | null
    output?: {
      total?: number
      done?: number
      approved?: number
      skipped?: number
      failed?: number
    } | null
  }>(`/dashboard/job-runs/${job_run_id}${qs}`)
}

/** Staff reply and/or decision on a player's appeal. */
export async function reviewScreeningAppeal(
  screening_id: string,
  body: { decision?: "accepted" | "denied"; message?: string },
) {
  return apiSend(`/dashboard/screenings/${screening_id}/appeals/review`, "POST", body)
}

export async function revertScreening(screening_id: string) {
  return apiSend(`/dashboard/screenings/${screening_id}/revert`, "POST", {})
}

export type ScreeningAnnounceRow = {
  player_id: number
  mention: string
  team_name: string | null
}

export type ScreeningAnnounceTemplate = {
  template?: string
  preview?: string
  default_channel_id?: string
  team_size?: number
  appealable?: ScreeningAnnounceRow[]
  non_appealable?: ScreeningAnnounceRow[]
  sent_at?: string
  message_id?: string
  appeals_open?: boolean
  vars?: string[]
  summary?: Record<string, unknown>
}

export async function getScreeningAnnounceTemplate(edition_id: string) {
  return apiGet<ScreeningAnnounceTemplate>(
    `/dashboard/editions/${edition_id}/screenings/announce-template`,
  )
}

export async function announceScreeningResults(
  edition_id: string,
  body?: {
    message?: string
    resend?: boolean
    dry_run?: boolean
    channel_id?: string
    delivery?: "bot" | "manual"
  },
) {
  return apiSend<{
    already_sent?: boolean
    sent_at?: string
    message_id?: string
    preview?: string
    channel_id?: string
    delivery?: "bot" | "manual"
    appeals_open?: boolean
  }>(`/dashboard/editions/${edition_id}/screenings/announce-results`, "POST", body ?? {})
}

export type TeamRecord = {
  team_id: number
  wins: number
  losses: number
  currentRound: { id: number; name: string } | null
}

export type StarSummary = {
  count: number
  average: number | null
  min: number | null
  max: number | null
}

export async function getTeamRecords(edition_id: string) {
  return apiGet<TeamRecord[]>(`/dashboard/stats/editions/${edition_id}/team-records`)
}

export async function getStarSummaries(edition_id: string) {
  return apiGet<{
    mappools: Array<StarSummary & { mappool_id: number }>
    rounds: Array<StarSummary & { round_id: number }>
  }>(`/dashboard/stats/editions/${edition_id}/star-summaries`)
}

export type SlotScore = { best: number; average: number; plays: number }

export type ScoreStats = {
  slots: string[]
  teams: Array<{ team_id: number; slots: Record<string, SlotScore> }>
  players: Array<{
    player_id: number
    team_id: number | null
    plays: number
    best: number
    average: number
    accuracy: number | null
  }>
  leaderboards: Array<{
    slot: string
    entries: Array<{ player_id: number; team_id: number | null; score: number }>
  }>
}

export async function getScoreStats(edition_id: string, round_id?: string) {
  const query = round_id ? `?roundId=${encodeURIComponent(round_id)}` : ""
  return apiGet<ScoreStats>(`/dashboard/stats/editions/${edition_id}/score-stats${query}`)
}

export type DraftSlotStats = {
  slot: string
  picks: number
  bans: number
  protects: number
  pick_rate: number
  ban_rate: number
  protect_rate: number
}

export type DraftStats = {
  drafts: number
  slots: DraftSlotStats[]
  rounds: Array<{ round_id: number | null; drafts: number; slots: DraftSlotStats[] }>
}

export async function getDraftStats(edition_id: string) {
  return apiGet<DraftStats>(`/dashboard/stats/editions/${edition_id}/draft-stats`)
}

export async function getStandings(edition_id: string, division_id: string) {
  return apiGet<unknown[]>(
    `/dashboard/editions/${edition_id}/standings?division_id=${encodeURIComponent(division_id)}`,
  )
}

export async function getLadderBoard(edition_id: string) {
  return apiGet<Record<string, unknown>>(`/dashboard/editions/${edition_id}/ladder/board`)
}

export async function upsertPlacement(edition_id: string, body: unknown) {
  return apiSend(`/dashboard/editions/${edition_id}/placements`, "POST", body)
}

export async function getAuditLogs(edition_id: string, params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/dashboard/editions/${edition_id}/audit-logs${qs}`)
}

export async function getAuditLog(edition_id: string, log_id: string) {
  return apiGet<Record<string, unknown>>(
    `/dashboard/editions/${edition_id}/audit-logs/${log_id}`,
  )
}

export async function getDiscordSetup(edition_id: string) {
  return apiGet<Record<string, unknown>>(`/dashboard/editions/${edition_id}/discord-setup`)
}

export async function patchDiscordSetup(edition_id: string, setup: unknown) {
  return apiSend(`/dashboard/editions/${edition_id}/discord-setup`, "PATCH", { setup })
}

export async function applyDiscordSetup(edition_id: string) {
  return apiSend(`/dashboard/editions/${edition_id}/discord-setup/apply`, "POST", {})
}

export async function listDivisions(tournament_id: string) {
  return apiGet<unknown[]>(`/dashboard/tournaments/${tournament_id}/divisions`)
}

export async function createDivision(tournament_id: string, body: unknown) {
  return apiSend("/dashboard/divisions", "POST", {
    ...(typeof body === "object" && body ? body : {}),
    tournament_id,
  })
}

export async function patchDivision(_tournament_id: string, division_id: string, body: unknown) {
  return apiSend(`/dashboard/divisions/${division_id}`, "PATCH", body)
}

export async function deleteDivision(_tournament_id: string, division_id: string) {
  return apiSend(`/dashboard/divisions/${division_id}`, "DELETE")
}

export async function ensureDefaultDivision(tournament_id: string) {
  return apiSend(`/dashboard/tournaments/${tournament_id}/divisions/ensure-default`, "POST", {
    tournament_id,
  })
}

export async function listEligibility(edition_id: string) {
  return apiGet<unknown[]>(`/dashboard/editions/${edition_id}/eligibility-policies`)
}

export async function createEligibility(edition_id: string, body: unknown) {
  return apiSend(`/dashboard/editions/${edition_id}/eligibility-policies`, "POST", body)
}

export async function patchEligibility(_edition_id: string, policy_id: string, body: unknown) {
  return apiSend(`/dashboard/eligibility-policies/${policy_id}`, "PATCH", body)
}

export async function deleteEligibility(_edition_id: string, policy_id: string) {
  return apiSend(`/dashboard/eligibility-policies/${policy_id}`, "DELETE")
}

export async function evaluateEligibility(policy_id: string, body?: unknown) {
  return apiSend(`/dashboard/eligibility-policies/${policy_id}/evaluate`, "POST", body ?? {})
}

export async function applyEligibilityToPlayer(policy_id: string, body: unknown) {
  return apiSend(
    `/dashboard/eligibility-policies/${policy_id}/apply-to-player`,
    "POST",
    body,
  )
}

export async function listNotifications() {
  return apiGet<unknown[]>("/dashboard/notifications")
}

export async function enqueueNotification(body: unknown) {
  return apiSend("/dashboard/notifications", "POST", body)
}

export async function listContributors(params?: Record<string, string>) {
  const qs = params ? `?${new URLSearchParams(params)}` : ""
  return apiGet<unknown>(`/dashboard/contributors${qs}`)
}

export async function createContributor(body: unknown) {
  return apiSend("/dashboard/contributors", "POST", body)
}

export async function patchContributor(id: string, body: unknown) {
  return apiSend(`/dashboard/contributors/${id}`, "PATCH", body)
}

export async function deleteContributor(id: number) {
  return apiSend(`/dashboard/contributors/${id}`, "DELETE")
}

export type TournamentBrandAsset = "icon" | "cover" | "banner" | "favicon" | "background"

/** Brand assets (icon/cover/banner/favicon) live on the tournament, not the edition portal. */
export async function uploadTournamentAsset(
  tournament_id: string,
  asset: TournamentBrandAsset,
  file: File,
) {
  const form = new FormData()
  form.append("file", file)
  return request<Record<string, unknown>>(
    `/dashboard/tournaments/${tournament_id}/${asset}`,
    { method: "POST", body: form },
  )
}

export async function clearTournamentAsset(tournament_id: string, asset: TournamentBrandAsset) {
  return apiSend<Record<string, unknown>>(
    `/dashboard/tournaments/${tournament_id}/${asset}`,
    "DELETE",
  )
}

export type TournamentFontRole = "body" | "heading"

/** Uploads a woff2/woff/ttf/otf file (max 2 MB) used for one text role. */
export async function uploadTournamentFont(tournament_id: string, role: TournamentFontRole, file: File) {
  const form = new FormData()
  form.append("file", file)
  return request<{ url: string; role: TournamentFontRole }>(
    `/dashboard/tournaments/${tournament_id}/fonts/${role}`,
    { method: "POST", body: form },
  )
}

export async function clearTournamentFont(tournament_id: string, role: TournamentFontRole) {
  return apiSend<Record<string, unknown>>(
    `/dashboard/tournaments/${tournament_id}/fonts/${role}`,
    "DELETE",
  )
}

/**
 * Replaces the tournament theme: `colors` is the full palette (`settings.colors`);
 * `fonts` and `sizes` replace their groups in `settings.theme` (`null` clears a key).
 */
export async function patchTournamentTheme(
  tournament_id: string,
  theme: {
    colors: Record<string, string>
    fonts?: Record<string, unknown>
    sizes?: Record<string, unknown>
    backgroundEffects?: Record<string, unknown>
  },
) {
  return apiSend<Record<string, unknown>>(
    `/dashboard/tournaments/${tournament_id}/theme`,
    "PATCH",
    { theme },
  )
}

/** Upload image into edition portal media library; returns `{ url, portal }`. */
export async function uploadEditionPortalMedia(edition_id: string, file: File) {
  const form = new FormData()
  form.append("file", file)
  return request<{ url: string; portal?: Record<string, unknown> }>(
    `/dashboard/editions/${edition_id}/media`,
    { method: "POST", body: form },
  )
}

/** Upload image into tournament hub portal media library; returns `{ url, portal }`. */
export async function uploadTournamentPortalMedia(tournament_id: string, file: File) {
  const form = new FormData()
  form.append("file", file)
  return request<{ url: string; portal?: Record<string, unknown> }>(
    `/dashboard/tournaments/${tournament_id}/media`,
    { method: "POST", body: form },
  )
}

/** What the signed-in user may do in one edition (drives nav and actions). */
export async function getEditionAccess(edition_id: string) {
  return apiGet<StaffAccess>(`/user/editions/${edition_id}/capabilities`)
}
