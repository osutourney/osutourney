import { z } from 'zod';
import { messageVersionSchema } from './messaging.js';
export * from './competition-views.js';
export * from './entity-views.js';
export type { Conforms, Expect } from './view-conforms.js';
export * from './messaging.js';
export * from './ids.js';
export * from './json.js';
export * from './site-pages.js';
export * from './tournament-language.js';
export * from './site-templates.js';
export * from './dashboard.js';
export * from './branding.js';
export * from './site-theme.js';
export * from './screening-appeal.js';
export * from './bancho-irc.js';
export * from './competition.js';
export * from './match-meta.js';
export * from '@osutourney/slots';
export * from './broadcast-templates.js';
export * from './referee-helpers.js';
export * from './referee-releases.js';
export * from './referee-rules-facts.js';
export * from './node-draft.js';
export * from './draft-phase-order.js';
export * from './match-draft-domain.js';
export * from './divisions.js';
export * from './community.js';
export * from './ratings.js';
export * from './mod-score.js';
export * from './beatmap-stats.js';
export * from './fm-rules-inheritance.js';
export * from './features.js';
export * from './platform-features.js';
export * from './staff-access.js';
export * from './staff-card.js';
export * from './tickets.js';
export * from './round-templates.js';
export * from './qualifier-advancement.js';
export * from './group-stage.js';
export * from './format-summary.js';
export * from './format-presets.js';
export * from './site-view-bundles.js';
export * from './seasonal-skin.js';
export * from './pagination.js';
export * from './api-inputs.js';
export * from './client-tokens.js';
export * from './edition-modules.js';
export * from './bbx-context.js';
export * from './bbx-actions.js';
export * from './bracket-layout.js';
export * from './status-tone.js';
export * from './edition-registration.js';
export * from './roster-draft.js';
export * from './roster-rules.js';
export * from './team-draft.js';

import { idSchema } from './ids.js';
import { seasonHemisphereSchema, seasonSkinPreferenceSchema } from './seasonal-skin.js';

export const healthJobPayloadSchema = z.object({
  v: messageVersionSchema,
  event_id: z.string().min(1),
  requestedAt: z.string().datetime(),
  source: z.enum(['api', 'ws', 'manual']).default('manual'),
});

export type HealthJobPayload = z.infer<typeof healthJobPayloadSchema>;

/** Per-worker queue used to route IRC account jobs to the session lease owner. */
export const banchoIrcAccountQueueName = (workerId: string) => `bancho.irc.account.${workerId}`;

export const QUEUE_NAMES = {
  health: 'health',
  competitionImportOsuScores: 'competition.import-osu-scores',
  mappoolGeneratePack: 'mappool.generate-pack',
  /** Cron: star ratings still unknown, asked to osu! with the slot's mods */
  mappoolRefreshStarRatings: 'mappool.refresh-star-ratings',
  notifyDeliver: 'notify.deliver',
  editionLifecycle: 'edition.lifecycle',
  communitySurveys: 'community.surveys',
  communityFollows: 'community.follows',
  outboxEffects: 'outbox.effects',
  ratingsRebuild: 'ratings.rebuild',
  mappoolSweepPacks: 'mappool.sweep-packs',
  billingReconcile: 'billing.reconcile',
  /** Cron: top_n qualifier standings → bracket when delay elapsed */
  /** Bulk approve players that pass edition eligibility during screening */
  rosterAutoScreen: 'roster.auto-screen',
  rosterRefreshStats: 'roster.refresh-stats',
  /** Ends the turns of captain drafts whose time ran out */
  rosterDraftTurn: 'roster.draft-turn',
  banchoIrcCommands: 'bancho.irc.commands',
  /** Session broker: lazy connect/reuse/idle-close and config tests */
  banchoIrcAccount: 'bancho.irc.account',
  /** Cron: ensure IRC sessions for lobbies inside the warmup window */
  banchoIrcWarmup: 'bancho.irc.warmup',
  /** Shared claim queue when no sticky workers are registered yet */
  banchoLobbyDispatch: 'bancho.lobby.dispatch',
  /** Redis pub/sub channel for IRC → lobby workers (not BullMQ) */
  banchoIrcEventsChannel: 'bancho:irc:events',
} as const;

/** BullMQ queue for a sticky bancho lobby worker */
export function banchoLobbyQueueName(workerId: string): string {
  return `bancho.lobby.${workerId}`;
}

export const wsPingSchema = z.object({
  message: z.string().min(1).max(200).default('ping'),
});

export type WsPing = z.infer<typeof wsPingSchema>;

const jsonRecordSchema = z.record(z.unknown());

/** Cosmetic identity supplied by the client; userId always comes from the JWT. */
export const presenceAvatarInputSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  avatarUrl: z.string().max(512).nullable().optional(),
});
export type PresenceAvatarInput = z.infer<typeof presenceAvatarInputSchema>;

export const presenceAvatarSchema = z.object({
  userId: z.string().min(1),
  name: z.string().min(1),
  avatarUrl: z.string().nullable(),
  socketId: z.string().optional(),
});
export type PresenceAvatar = z.infer<typeof presenceAvatarSchema>;

export const presenceSnapshotSchema = z.object({
  room: z.string().min(1),
  users: z.array(presenceAvatarSchema),
});
export type PresenceSnapshot = z.infer<typeof presenceSnapshotSchema>;

export const wsRoomSubscriptionSchema = z.object({
  edition_id: idSchema.optional(),
  lobby_id: idSchema.optional(),
  room: z.string().regex(/^(edition|lobby|bracket-node|match|team-workspace|team-sheet|team|user|round|mappool):\d+$/i).optional(),
  presence: presenceAvatarInputSchema.optional(),
}).refine((value) => [value.edition_id, value.lobby_id, value.room].filter(Boolean).length === 1, {
  message: 'exactly one room id is required',
});

export const realtimeEnvelopeSchema = z.object({
  v: messageVersionSchema,
  room: z.string().min(1),
  event: z.string().min(1),
  data: z.unknown(),
});

export const lifecycleJobSchema = z.object({
  v: messageVersionSchema,
  event_id: z.string().min(1),
  job_run_id: idSchema.optional(),
});
export const billingReconcileJobSchema = lifecycleJobSchema;

export const registerPlayerSchema = z.object({
  edition_id: idSchema,
  user_id: idSchema,
  country: z.string().min(1).max(8).nullish(),
  timezone: z.string().min(1).max(64).nullish(),
  rank: z.number().int().positive().nullish(),
});
/** Public portal self-registration (player / free agent). `teamId` asks its captain to join. */
export const selfRegisterPlayerSchema = z.object({
  teamId: idSchema.optional(),
  country: z.string().min(1).max(8).nullish(),
  timezone: z.string().min(1).max(64).nullish(),
});
/** Public portal: create a team when `teamFormationMode` is `players`. */
export const selfCreateTeamSchema = z.object({
  name: z.string().min(1).max(96),
  logoUrl: z.string().url().nullish(),
  icon: z.string().url().nullish(),
  /** Optional cover/banner URL stored in `teams.settings.banner`. */
  banner: z.string().url().nullish(),
  bannerUrl: z.string().url().nullish(),
  /**
   * Other members (excluding the captain). Resolved by osu! id or username among
   * users already on the platform; each one gets an invite and joins by accepting it.
   */
  memberOsuIds: z.array(z.string().min(1).max(32)).max(16).optional(),
  memberNames: z.array(z.string().min(1).max(64)).max(16).optional(),
});
/** Dedicated status patch for `PATCH …/players/:id/status`. */
export const updatePlayerStatusSchema = z.object({ status: z.string().min(1).max(32) });
export const updatePlayerSchema = z.object({
  status: z.string().min(1).max(32).optional(),
  country: z.string().min(1).max(8).nullish(),
  timezone: z.string().min(1).max(64).nullish(),
  rank: z.number().int().positive().nullish(),
  rating: z.number().min(0).max(1_000_000).nullish(),
  /** Fixes the tier by hand; `null` goes back to the one that the edition rules give. */
  tier: z.string().trim().min(1).max(12).nullish(),
  badge: z.string().min(1).max(64).nullish(),
  isReserve: z.boolean().optional(),
  team_id: idSchema.nullish(),
  profile: z.record(z.unknown()).optional(),
});
/** Staff may exceed the roster cap, but has to say why (kept in the audit log). */
const forceRosterFields = {
  force: z.boolean().optional(),
  reason: z.string().trim().min(3).max(500).optional(),
};
const forceHasReason = (value: { force?: boolean; reason?: string }) => !value.force || Boolean(value.reason);
const forceReasonMessage = { message: 'A reason is required to exceed the roster size', path: ['reason'] };
export const assignPlayerTeamSchema = z.object({
  team_id: idSchema,
  isReserve: z.boolean().optional(),
  ...forceRosterFields,
}).refine(forceHasReason, forceReasonMessage);

/** Go repairRoster (replace only). */
export const repairRosterSchema = z.object({
  team_id: idSchema,
  outgoing_player_id: idSchema,
  incoming_player_id: idSchema,
  mode: z.literal('replace').default('replace'),
});
/** Go rostersTransfer. */
export const transferRosterSchema = z.object({
  player_id: idSchema,
  to_team_id: idSchema.optional(),
  toTeamId: idSchema.optional(),
  as_reserve: z.boolean().optional(),
  asReserve: z.boolean().optional(),
  ...forceRosterFields,
}).refine((v) => Boolean(v.to_team_id || v.toTeamId), { message: 'to_team_id is required' })
  .refine(forceHasReason, forceReasonMessage);
export const balanceFreeAgentsSchema = z.object({
  edition_id: idSchema,
  include_existing_teams: z.boolean().optional(),
  includeExistingTeams: z.boolean().optional(),
});
export const screeningAnnounceResultsSchema = z.object({
  message: z.string().max(4000).optional(),
  resend: z.boolean().optional(),
  dry_run: z.boolean().optional(),
  channel_id: z.string().min(1).max(64).optional(),
  delivery: z.enum(['bot', 'manual']).optional(),
});
export const apiKeyAccessModeSchema = z.enum(['read', 'write']);
export type ApiKeyAccessMode = z.infer<typeof apiKeyAccessModeSchema>;

/** Create a guild-scoped integration API key (`ot_…`). */
export const createUserApiKeySchema = z.object({
  name: z.string().min(1).max(128),
  guild_id: z.string().min(1).max(32),
  access_mode: apiKeyAccessModeSchema.default('read'),
  /** `"all"` or a non-empty list of tournament ids hosted by that guild. */
  tournament_ids: z.union([
    z.literal('all'),
    z.array(z.coerce.number().int().positive()).min(1),
  ]).default('all'),
});
export type CreateUserApiKeyDto = z.infer<typeof createUserApiKeySchema>;
export const userThemeSchema = z.enum(['light', 'dark', 'system']);
export type UserTheme = z.infer<typeof userThemeSchema>;
/** Per-user preferences persisted server-side (theme in profile, timezone column). */
export const updateUserPreferencesSchema = z
  .object({
    theme: userThemeSchema.optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    /** Seasonal platform skin: auto by calendar, forced season, or off. */
    seasonSkin: seasonSkinPreferenceSchema.optional(),
    /** Hemisphere used when `seasonSkin` is `auto`. */
    seasonHemisphere: seasonHemisphereSchema.optional(),
  })
  .refine(
    (value) =>
      value.theme !== undefined ||
      value.timezone !== undefined ||
      value.seasonSkin !== undefined ||
      value.seasonHemisphere !== undefined,
    { message: 'At least one preference is required' },
  );
export type UpdateUserPreferencesInput = z.infer<typeof updateUserPreferencesSchema>;
/** Public entity id (numeric bigint PK). */
export const publicIdRefSchema = idSchema;
export const tournamentCardsBodySchema = z.object({
  tournament_ids: z.array(publicIdRefSchema).default([]),
  edition_ids: z.array(publicIdRefSchema).default([]),
}).refine((v) => v.tournament_ids.length + v.edition_ids.length > 0, {
  message: 'tournament_ids or edition_ids required',
}).refine((v) => v.tournament_ids.length + v.edition_ids.length <= 80, {
  message: 'max 80 ids per request',
});
export const searchTournamentsBodySchema = z.object({
  page: z.number().int().positive().default(1),
  limit: z.number().int().positive().max(200).default(20),
  guild_id: z.string().min(1).max(32).optional(),
  name: z.string().min(1).max(128).optional(),
  teamSize: z.string().min(1).max(16).optional(),
  country: z.string().min(1).max(8).optional(),
  timezone: z.string().min(1).max(64).optional(),
  gamemode: z.string().min(1).max(32).optional(),
  rank: z.string().min(1).max(16).optional(),
});
export const exportFormatSchema = z.enum(['csv', 'json']).default('csv');
export const exportStatsKindSchema = z.enum(['players', 'teams']);

export const teamSourceSchema = z.enum(['manual', 'player', 'auto', 'draft', 'tryout']);
export const createTeamSchema = z.object({
  edition_id: idSchema,
  franchise_id: idSchema.optional(),
  captain_id: idSchema.nullish(),
  name: z.string().min(1).max(96),
  logoUrl: z.string().url().nullish(),
  /** Alias for logoUrl (Go/Nest `icon`). */
  icon: z.string().url().nullish(),
  status: z.string().min(1).max(32).optional(),
  source: teamSourceSchema.optional(),
  seed: z.number().int().positive().nullish(),
  averageRank: z.number().int().positive().nullish(),
  countries: z.array(z.string().min(1).max(8)).optional(),
  editorPlayerIds: z.array(idSchema).optional(),
  settings: jsonRecordSchema.optional(),
});
export const updateTeamSchema = createTeamSchema.omit({ edition_id: true }).partial();

export const createStaffMemberSchema = z.object({
  edition_id: idSchema,
  user_id: idSchema,
  roles: z.array(z.string().min(1)).default([]),
  permissions: z.array(z.string().min(1)).default([]),
  scopeType: z.enum(['country', 'region', 'division']).nullish(),
  regionCodes: z.array(z.string().min(1)).default([]),
  division_id: idSchema.nullish(),
  hostGuildId: z.string().min(1).max(32).nullish(),
  /** Hosts create active; staff apply creates inactive pending approval. */
  active: z.boolean().optional(),
});
export const setStaffStatusSchema = z.object({ active: z.boolean() });
export const updateStaffMemberSchema = z.object({
  roles: z.array(z.string().min(1)).optional(),
  permissions: z.array(z.string().min(1)).optional(),
  scopeType: z.enum(['country', 'region', 'division']).nullish(),
  regionCodes: z.array(z.string().min(1)).optional(),
  division_id: idSchema.nullish(),
  hostGuildId: z.string().min(1).max(32).nullish(),
  active: z.boolean().optional(),
});
export type UpdateStaffMemberDto = z.infer<typeof updateStaffMemberSchema>;
export const applyStaffMemberSchema = z.object({
  roles: z.array(z.string().min(1)).min(1),
});
export type ApplyStaffMemberDto = z.infer<typeof applyStaffMemberSchema>;

export const createInviteSchema = z.object({
  team_id: idSchema,
  user_id: idSchema,
  invited_by: idSchema.nullish(),
  expiresAt: z.coerce.date().nullish(),
});
export const inviteActionSchema = z.object({ user_id: idSchema.optional() });
/** Captain invites one player by osu! id or username. */
export const invitePlayerSchema = z.object({ member: z.string().trim().min(1).max(64) });
/** What a player or captain can do with a pending invite or join request. */
export const inviteResponseSchema = z.enum(['accept', 'reject', 'cancel']);
export type InviteResponse = z.infer<typeof inviteResponseSchema>;

export const screenPlayerSchema = z.object({
  edition_id: idSchema,
  player_id: idSchema,
  reviewer_id: idSchema.nullish(),
  status: z.string().min(1).max(24).default('pending'),
  result: jsonRecordSchema.default({}),
  notes: z.string().nullish(),
  appealable: z.boolean().optional(),
});
export const finalizeScreeningSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  reviewer_id: idSchema.nullish(),
  result: jsonRecordSchema.optional(),
  notes: z.string().nullish(),
  /** Whether the screened player may appeal this decision. */
  appealable: z.boolean().optional(),
});
/** Worker job: auto-approve pending players that pass edition eligibility. */
export const rosterAutoScreenJobSchema = z.object({
  v: messageVersionSchema,
  event_id: z.string().min(1),
  edition_id: idSchema,
  job_run_id: idSchema,
  mode: z.enum(['approve_passers']).default('approve_passers'),
});
export type RosterAutoScreenJob = z.infer<typeof rosterAutoScreenJobSchema>;
/** Reads rank, PP and badges of every player from osu! again. */
export const rosterRefreshStatsJobSchema = z.object({
  v: messageVersionSchema,
  event_id: z.string().uuid(),
  edition_id: idSchema,
  job_run_id: idSchema,
});
export type RosterRefreshStatsJob = z.infer<typeof rosterRefreshStatsJobSchema>;
export const rosterAutoScreenProgressSchema = z.object({
  total: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
  approved: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
});
export type RosterAutoScreenProgress = z.infer<typeof rosterAutoScreenProgressSchema>;
export const upsertPlacementSchema = z.object({
  edition_id: idSchema,
  team_id: idSchema,
  division_id: idSchema,
  position: z.number().int().positive().nullish(),
  points: z.number().int().default(0),
  metadata: jsonRecordSchema.optional(),
});
/**
 * V1 has no cross-division movement, playoff materialisation, or tryout flow.
 * The legacy `edition_movements` tables remain readable for historical data,
 * but no request schema exposes those actions.
 */

export * from './edition-settings.js';

export type RegisterPlayerDto = z.infer<typeof registerPlayerSchema>;
export type UpdatePlayerDto = z.infer<typeof updatePlayerSchema>;
export type CreateTeamDto = z.infer<typeof createTeamSchema>;
export type UpdateTeamDto = z.infer<typeof updateTeamSchema>;
export type CreateStaffMemberDto = z.infer<typeof createStaffMemberSchema>;
export type CreateInviteDto = z.infer<typeof createInviteSchema>;
export type ScreenPlayerDto = z.infer<typeof screenPlayerSchema>;
export type UpsertPlacementDto = z.infer<typeof upsertPlacementSchema>;
export * from './read-views.js';
export * from './lobby-settings.js';
export * from './stored-edition-settings.js';
export * from './stored-tournament-settings.js';
export * from './mappool-rules.js';
