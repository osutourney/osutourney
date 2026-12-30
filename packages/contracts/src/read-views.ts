import { z } from 'zod';
import { platformRoleSchema } from './platform-features.js';
import { TICKET_CATEGORIES, TICKET_STATUSES } from './tickets.js';

/**
 * Reads of team preparation, operations and the rest of the dashboard, as they travel.
 * Endpoints may send more; only the declared fields are promised.
 */
const id = z.number().int();
const int = z.number().int();
const text = z.string();
const bool = z.boolean();
const json = z.record(z.unknown());
const stored = { createdAt: text, updatedAt: text };

const person = z.object({ user_id: id, player_id: id.nullable(), name: text, avatar: text.nullable() });
const sheetBase = z.object({
  id: id, team_id: id, name: text, content: json, version: int, published: bool, ...stored,
});

export const teamSheetViewSchema = sheetBase.extend({
  edition_id: id.nullable(),
  team_name: text,
  workspace_id: id.nullable(),
  standalone: bool,
  members: z.array(person),
});
export type TeamSheetView = z.infer<typeof teamSheetViewSchema>;

export const teamWorkspaceViewSchema = z.object({
  id: id,
  team_id: id,
  slug: text,
  name: text,
  settings: json,
  captain_id: id.nullable(),
  edition_id: id.nullable(),
  tournament_name: text.nullable(),
  editionName: text.nullable(),
  gamemode: text.nullable(),
  standalone: bool,
  icon: text.nullable(),
  sheets: z.array(sheetBase),
  default_sheet_id: id.nullable(),
  ...stored,
});
export type TeamWorkspaceView = z.infer<typeof teamWorkspaceViewSchema>;

export const teamWorkspaceDetailViewSchema = teamWorkspaceViewSchema.extend({
  members: z.array(person),
  round_maps: json,
});
export type TeamWorkspaceDetailView = z.infer<typeof teamWorkspaceDetailViewSchema>;

export const teamInviteViewSchema = z.object({
  id: id, team_id: id, user_id: id, status: text, username: text,
  invited_by: id.nullable(), expiresAt: text.nullable(), respondedAt: text.nullable(), ...stored,
});
export type TeamInviteView = z.infer<typeof teamInviteViewSchema>;

export const workspaceJoinLinkViewSchema = z.object({ workspace: z.object({ id: id }), token: text });
export type WorkspaceJoinLinkView = z.infer<typeof workspaceJoinLinkViewSchema>;

export const availabilityViewSchema = z.object({
  id: id, user_id: id, edition_id: id.nullable(), startsAt: text, endsAt: text,
  timezone: text.nullable(), recurrence: json, notes: text.nullable(), ...stored,
});
export type AvailabilityView = z.infer<typeof availabilityViewSchema>;

export const scheduleRequestViewSchema = z.object({
  id: id, edition_id: id, team_id: id.nullable(), requested_by: id, type: text, status: text,
  requestedAt: text.nullable(), payload: json, resolution: json, ...stored,
});
export type ScheduleRequestView = z.infer<typeof scheduleRequestViewSchema>;

export const screeningViewSchema = z.object({
  id: id, edition_id: id, player_id: id, reviewer_id: id.nullable(), status: text, result: json,
  notes: text.nullable(), appealable: bool, appealStatus: text.nullable(), reviewedAt: text.nullable(),
  ...stored,
});
export type ScreeningView = z.infer<typeof screeningViewSchema>;

export const screeningQueueItemViewSchema = z.object({
  player: json, playerId: text, screening: json.nullable(), status: text,
  appeal: text.nullable(), username: text,
});
export type ScreeningQueueItemView = z.infer<typeof screeningQueueItemViewSchema>;

export const auditLogViewSchema = z.object({
  id: id, action: text, resource_type: text, resource_id: text.nullable(), occurred_at: text,
  actor_id: id.nullable(), actor_name: text.nullable(), actor_avatar: text.nullable(), actor_kind: text,
  before: json.nullable(), after: json.nullable(), edition_id: id.nullable(),
  request_id: text.nullable(), ip: text.nullable(), user_agent: text.nullable(), subject: json.nullable(),
});
export type AuditLogView = z.infer<typeof auditLogViewSchema>;

export const contributorViewSchema = z.object({
  id: id, user_id: id.nullable(), edition_id: id.nullable(), name: text,
  roles: z.array(z.unknown()), links: json, sortOrder: int, active: bool, ...stored,
});
export type ContributorView = z.infer<typeof contributorViewSchema>;

export const tournamentSummaryViewSchema = z.object({
  id: id, tournament_id: id, edition_id: id.nullable(), edition_count: int,
  name: text, short_name: text, edition_name: text.nullable(), main_guild_id: text.nullable(),
  icon: text.nullable(), cover: text.nullable(), banner: text.nullable(), favicon: text.nullable(),
  brand_color: text.nullable(), is_verified: bool, format: text.nullable(), status: text.nullable(),
  gamemode: text.nullable(), team_size: int.nullable(), min_rank: int.nullable(), max_rank: int.nullable(),
  countries: z.array(z.unknown()), timezone: text.nullable(),
  registration_opens_at: text.nullable(), registration_closes_at: text.nullable(),
  starts_at: text.nullable(), ends_at: text.nullable(),
  current_round: text.nullable(), current_round_status: text.nullable(),
  players: int, teams: int, matches: int, staff_count: int, active: bool, settings: json,
  staff: z.array(z.object({ name: text, avatar: text.nullable(), role: text })),
});
export type TournamentSummaryView = z.infer<typeof tournamentSummaryViewSchema>;

export const myTournamentViewSchema = tournamentSummaryViewSchema.extend({
  involvement: text, is_staff: bool, is_player: bool, staff_roles: z.array(text),
});
export type MyTournamentView = z.infer<typeof myTournamentViewSchema>;

export const divisionPoolEntryViewSchema = z.object({
  type: text, id: id, name: text, rank: int.nullable(), performance: z.number().nullable(),
  country: text.nullable(), status: text, division_id: id.nullable(), screened: bool, accepted: bool,
  teamId: id.nullable(), profile: json,
});
export type DivisionPoolEntryView = z.infer<typeof divisionPoolEntryViewSchema>;

export const divisionRecommendationViewSchema = z.object({
  entry: divisionPoolEntryViewSchema,
  fits: z.array(z.object({
    division_id: id, division_name: text, eligible: bool, score: z.number(), reasons: z.array(text),
  })),
  recommended_division_id: id.nullable(),
});
export type DivisionRecommendationView = z.infer<typeof divisionRecommendationViewSchema>;

export const lobbyDraftViewSchema = z.object({ match_id: id.nullable(), draft: json.nullable() });
export type LobbyDraftView = z.infer<typeof lobbyDraftViewSchema>;

export const matchCorrectionStateViewSchema = z.object({
  match_id: id, locked: bool, editable: bool, reason: text.nullable(),
  next_round_id: id.nullable(), next_bracket_node_id: id.nullable(),
});
export type MatchCorrectionStateView = z.infer<typeof matchCorrectionStateViewSchema>;

export const autorefStateViewSchema = z.object({
  enabled: bool, phase: text.nullable(), score: z.unknown(), mapsPlayed: z.unknown(),
  qualReplayQueue: z.array(z.unknown()), mpId: z.unknown(), channel: text.nullable(), url: text.nullable(),
  awaitingScoreApply: bool, awaitingScoreSince: text.nullable(), updatedAt: text.nullable(),
  last_autoref_score: z.unknown(),
  /** Stopped by `!panic`: staff are running the room. */
  held: bool, heldBy: text.nullable(),
});
export type AutorefStateView = z.infer<typeof autorefStateViewSchema>;

export const opsMeViewSchema = z.object({ role: platformRoleSchema });
export type OpsMeView = z.infer<typeof opsMeViewSchema>;

export const opsOverviewViewSchema = z.object({
  tournaments: int, editions: int, openRequests: int, activeMembers: int, users: int,
  licensedEditions: int, billingActions: int,
  pending_requests: int,
});
export type OpsOverviewView = z.infer<typeof opsOverviewViewSchema>;

export const opsTournamentViewSchema = z.object({
  id: id, name: text, short_name: text, main_guild_id: text.nullable(), is_verified: bool,
});
export type OpsTournamentView = z.infer<typeof opsTournamentViewSchema>;

export const opsDirectoryViewSchema = z.object({
  tournaments: z.array(opsTournamentViewSchema),
  editions: z.array(z.object({ id: id, name: text, status: text, tournament_id: id, index: int })),
  users: z.array(z.object({
    id: id, discord_id: text.nullable(), discord_name: text.nullable(), discord_avatar: text.nullable(),
    osu_id: text.nullable(), osu_name: text.nullable(), osu_avatar: text.nullable(),
  })),
});
export type OpsDirectoryView = z.infer<typeof opsDirectoryViewSchema>;

export const opsLicenseViewSchema = z.object({
  tournament_id: id, name: text, short_name: text,
  credits: int, licensedEditions: int, freeEditions: int,
});
export type OpsLicenseView = z.infer<typeof opsLicenseViewSchema>;

export const opsPaymentViewSchema = z.object({
  id: id, provider: text, type: text, status: text,
  amount: z.union([z.number(), text]).nullable(), currency: text.nullable(),
  providerActionId: text.nullable(), processedAt: text.nullable(), createdAt: text,
  tournament: z.object({ id: id, name: text }).nullable(),
});
export type OpsPaymentView = z.infer<typeof opsPaymentViewSchema>;

export const opsUserViewSchema = z.object({
  id: id, discordId: text.nullable(), osuId: text.nullable(), username: text, avatarUrl: text.nullable(),
  countryCode: text.nullable(), timezone: text.nullable(), profile: json, disabled: bool, ...stored,
});
export type OpsUserView = z.infer<typeof opsUserViewSchema>;

export const opsMemberViewSchema = z.object({
  id: id, user_id: id, role: text, permissions: z.array(z.unknown()), active: bool,
  username: text, discordId: text.nullable(), ...stored,
});
export type OpsMemberView = z.infer<typeof opsMemberViewSchema>;

export const platformRequestViewSchema = z.object({
  id: id, user_id: id, tournament_id: id.nullable(), type: text, status: text, payload: json,
  resolution: z.unknown(), reviewed_by: id.nullable(), reviewedAt: text.nullable(), ...stored,
});
export type PlatformRequestView = z.infer<typeof platformRequestViewSchema>;

export const stagingGrantViewSchema = z.object({
  id: id, user_id: id, granted_by: id.nullable(), reason: text.nullable(),
  expiresAt: text.nullable(), revokedAt: text.nullable(), ...stored,
});
export type StagingGrantView = z.infer<typeof stagingGrantViewSchema>;

/** Registered players, and those (and teams) a rule change would leave out. */
export const editionRuleImpactViewSchema = z.object({ entrants: int, players: int, teams: int });
export type EditionRuleImpactView = z.infer<typeof editionRuleImpactViewSchema>;

export const stagingSelfViewSchema = z.object({ allowed: bool, reason: text, gateEnabled: bool });
export type StagingSelfView = z.infer<typeof stagingSelfViewSchema>;

export const jobRunViewSchema = z.object({
  id: id, jobName: text, jobId: text.nullable(), status: text, attempts: int, input: z.unknown(),
  output: z.unknown(), error: z.unknown(), startedAt: text.nullable(), finishedAt: text.nullable(), ...stored,
});
export type JobRunView = z.infer<typeof jobRunViewSchema>;

export const botCommandViewSchema = z.object({
  group: text, groupDescription: text, name: text, description: text, min_role: text,
});
export type BotCommandView = z.infer<typeof botCommandViewSchema>;

export const discordEntityViewSchema = z.object({ id: text, name: text });
export type DiscordEntityView = z.infer<typeof discordEntityViewSchema>;

export const ticketViewSchema = z.object({
  id: id, guild_id: text, user_id: id, subject: text,
  category: z.enum(TICKET_CATEGORIES), status: z.enum(TICKET_STATUSES), ...stored,
});
export type TicketView = z.infer<typeof ticketViewSchema>;

export const botCommandPageViewSchema = z.object({
  lang: text,
  items: z.array(botCommandViewSchema),
  meta: z.object({
    page: int, limit: int, total: int, pages: int,
    catalogTotal: int, facets: z.object({ categories: z.array(text) }),
  }),
});
export type BotCommandPageView = z.infer<typeof botCommandPageViewSchema>;

export const myTeamCardViewSchema = z.object({
  id: id, name: text, logo_url: text.nullable(), tournament_id: id, tournament_name: text,
  edition_id: id, edition_name: text, status: text, gamemode: text.nullable(),
  team_size: int.nullable(), min_rank: int.nullable(), max_rank: int.nullable(), is_captain: bool,
});
export type MyTeamCardView = z.infer<typeof myTeamCardViewSchema>;

export const availabilityCalendarViewSchema = z.object({
  team_id: id, edition_id: id.nullable(), teamSize: int.nullable(), rosterCount: int,
  viewTimezone: text, from: text, to: text, mode: text,
  cells: z.array(z.object({
    viewKey: text, startAt: text, endAt: text, available: int, negotiable: int, unavailable: int,
    players: z.array(z.unknown()), color: text,
  })),
});
export type AvailabilityCalendarView = z.infer<typeof availabilityCalendarViewSchema>;

/** Sections are present only when asked for through \`sources\`. */
export const siteBundleViewSchema = z.object({
  edition_id: id,
  sources: z.array(text),
  rounds: z.array(json).optional(),
  matches: z.array(json).optional(),
  teams: z.array(json).optional(),
  staff: z.array(json).optional(),
  mappools: z.array(json).optional(),
  lobbies: z.array(json).optional(),
  ladderBoard: z.unknown(),
});
export type SiteBundleView = z.infer<typeof siteBundleViewSchema>;
