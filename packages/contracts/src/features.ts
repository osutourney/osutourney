import type { VoteSummary } from './community.js';
import { z } from 'zod';
import { messageVersionSchema } from './messaging.js';
import { editionWinConditionSchema } from './dashboard.js';
import { idSchema } from './ids.js';
import { httpUrlSchema } from './json.js';
import { fmRulesSchema } from './fm-rules.js';

const uuid = idSchema;
const json = z.record(z.unknown());

/** Ranking metric for standings / sheets / seeds (independent of Bancho MP scoremode). */
export const beatmapRankingMetricSchema = editionWinConditionSchema;
export type BeatmapRankingMetric = z.infer<typeof beatmapRankingMetricSchema>;

export const createMappoolSchema = z.object({
  edition_id: uuid,
  round_id: uuid.nullish(),
  name: z.string().min(1).max(128),
  status: z.string().min(1).max(24).optional(),
  rules: json.optional(),
});
export const updateMappoolSchema = createMappoolSchema.omit({ edition_id: true }).partial();
export const setMappoolVisibilitySchema = z.object({ published: z.boolean() });
/** `mappools.links`: videos of the showcase and where its streams are, oldest first. */
export const mappoolLinksSchema = z.object({
  showcaseUrls: z.array(httpUrlSchema(500)).max(10).default([]),
  streamUrls: z.array(httpUrlSchema(500)).max(10).default([]),
});
export type MappoolLinks = z.infer<typeof mappoolLinksSchema>;
export function readMappoolLinks(value: unknown): MappoolLinks {
  const parsed = mappoolLinksSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : { showcaseUrls: [], streamUrls: [] };
}
const beatmapMetadataSchema = json.superRefine((value, ctx) => {
  if (value.fmRules !== undefined) {
    const parsed = fmRulesSchema.safeParse(value.fmRules);
    if (!parsed.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'metadata.fmRules must match fmRulesSchema',
        path: ['fmRules'],
      });
    }
  }
  if (value.rankingMetric !== undefined && value.rankingMetric !== null && value.rankingMetric !== '') {
    const parsed = beatmapRankingMetricSchema.safeParse(value.rankingMetric);
    if (!parsed.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'metadata.rankingMetric must be score|accuracy|combo|score_v2',
        path: ['rankingMetric'],
      });
    }
  }
  if (value.enableFreeMod !== undefined && typeof value.enableFreeMod !== 'boolean') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'metadata.enableFreeMod must be a boolean',
      path: ['enableFreeMod'],
    });
  }
});
export const createBeatmapSchema = z.object({
  mappool_id: uuid,
  osuBeatmapId: z.number().int().positive(),
  slot: z.string().min(1).max(16),
  index: z.number().int().nonnegative(),
  title: z.string().nullish(),
  artist: z.string().nullish(),
  difficulty: z.string().nullish(),
  mapper: z.string().nullish(),
  /** User id of the mappooler (staff) who picked this map; `null` clears it. */
  pooler_id: uuid.nullish(),
  /** Staff cannot ban this map in a draft (the tiebreaker always is). */
  unbannable: z.boolean().optional(),
  /** Staff cannot protect this map in a draft (the tiebreaker always is). */
  unprotectable: z.boolean().optional(),
  mods: z.array(z.unknown()).optional(),
  metadata: beatmapMetadataSchema.optional(),
});
export const updateBeatmapSchema = createBeatmapSchema.omit({ mappool_id: true }).partial();
/** How to take a place that already has a map. A played one needs a reason to leave. */
export const slotTakeoverSchema = z.object({
  replace: z.boolean().default(false),
  reason: z.string().trim().max(300).optional(),
});
export type SlotTakeoverDto = z.infer<typeof slotTakeoverSchema>;
export const addBeatmapSchema = createBeatmapSchema.merge(slotTakeoverSchema);
export type AddBeatmapDto = z.infer<typeof addBeatmapSchema>;

/** A map proposed for a pool; it is not part of it until selected. */
export const suggestBeatmapSchema = z.object({
  osuBeatmapId: z.number().int().positive(),
  slot: z.string().trim().min(1).max(16).transform((slot) => slot.toUpperCase()),
  mods: z.array(z.string().min(1).max(8)).max(8).default([]),
  /** Why it was proposed, for the staff only. */
  note: z.string().trim().max(500).optional(),
  /** What the map tests (consistency, stamina…); the pool shows it once selected. */
  comment: z.string().trim().max(500).optional(),
});
export type SuggestBeatmapDto = z.infer<typeof suggestBeatmapSchema>;
export type SuggestionView = {
  id: number;
  osuBeatmapId: number;
  slot: string;
  mods: unknown;
  title: string | null;
  artist: string | null;
  difficulty: string | null;
  mapper: string | null;
  starRating: number | null;
  starRatingMods: number | null;
  note: string | null;
  /** What osu! said of the map when proposed: `coverUrl`, `beatmapSetId`, stats. */
  metadata: unknown;
  createdAt: string;
  suggestedBy: { id: number; username: string | null; avatarUrl: string | null } | null;
  votes: VoteSummary;
};
export type ReplayView = {
  id: number;
  playerName: string;
  uploaded_by: number | null;
  uploader: string | null;
  mods: string[];
  n300: number;
  n100: number;
  n50: number;
  geki: number;
  katu: number;
  miss: number;
  score: number;
  maxCombo: number;
  perfect: boolean;
  accuracy: number;
  playedAt: string;
  /** Download of the file. */
  url: string;
};
export const selectSuggestionSchema = slotTakeoverSchema.extend({
  /** Order in the pool; omitted keeps the replaced one, or goes last. */
  index: z.number().int().nonnegative().optional(),
});
export type SelectSuggestionDto = z.infer<typeof selectSuggestionSchema>;

/** PATCH beatmap metadata.fmRules only (typed). */
/** `fmRules: null` clears the override so the level inherits from the one above. */
export const patchBeatmapFmRulesSchema = z.object({
  fmRules: fmRulesSchema.nullable(),
});
export const patchMappoolFmRulesSchema = patchBeatmapFmRulesSchema;
export type PatchBeatmapFmRulesDto = z.infer<typeof patchBeatmapFmRulesSchema>;
export const mappoolPackJobSchema = z.object({
  v: messageVersionSchema,
  event_id: z.string().min(1),
  mappool_id: idSchema,
  job_run_id: idSchema,
});
export const refreshStarRatingsJobSchema = z.object({ v: messageVersionSchema, event_id: z.string().min(1) });
/** Timer: ask for reviews of editions that have just ended. */
export const surveysJobSchema = z.object({ v: messageVersionSchema, event_id: z.string().min(1) });
/** Timer: tell followers what changed about their matches. */
export const followsJobSchema = z.object({ v: messageVersionSchema, event_id: z.string().min(1) });
/** Timer: tell staff about matches that moved and places left empty. */
export const staffShiftsJobSchema = z.object({ v: messageVersionSchema, event_id: z.string().min(1) });
/** Timer: bring the Discord roles of members up to date. */
/** Timer: what the bot posts on its own about matches and the week ahead. */
export const discordPostsJobSchema = z.object({ v: messageVersionSchema, event_id: z.string().min(1) });
export const memberRolesJobSchema = z.object({ v: messageVersionSchema, event_id: z.string().min(1) });
/** Timer: recompute ratings from the match history. */
export const ratingsJobSchema = z.object({ v: messageVersionSchema, event_id: z.string().min(1) });

export const ensureTeamSheetSchema = z.object({
  team_id: uuid,
  name: z.string().min(1).max(128).default('default'),
  round_id: uuid.optional(),
});
export const syncTeamSheetsSchema = z.object({ team_id: uuid });
export const generateTeamSheetLineupsSchema = z.object({
  beatmap_id: uuid.optional(),
  rosterCap: z.number().int().positive().optional(),
});
export const acceptWorkspaceOpenTokenSchema = z.object({
  token: z.string().min(8).max(128),
  user_id: uuid.optional(),
});
export const upsertTeamSheetSchema = z.object({
  lineup: z.array(z.unknown()).optional(),
  comforts: z.unknown().optional(),
  votes: z.array(z.unknown()).optional(),
  marks: z.array(z.unknown()).optional(),
  comments: z.array(z.unknown()).optional(),
  scores: z.array(z.record(z.unknown())).optional(),
  meta: json.optional(),
  published: z.boolean().optional(),
});
export const setTeamSheetReadersSchema = z.object({ readers: z.array(uuid) });
export const teamSheetPreferenceSchema = z.enum(['ban', 'protect', 'pick']);
export const patchTeamSheetFieldSchema = z.object({
  field: z.enum(['lineup', 'comforts', 'votes', 'marks', 'comments', 'scores', 'meta']),
  value: z.unknown(),
});
export const upsertTeamSheetVoteSchema = z.object({
  player_id: uuid,
  beatmap_id: uuid,
  vote: teamSheetPreferenceSchema.nullable().optional(),
});
export const upsertTeamSheetMarkSchema = z.object({
  beatmap_id: uuid,
  mark: teamSheetPreferenceSchema.nullable().optional(),
});
export const upsertTeamSheetCommentSchema = z.object({
  player_id: uuid,
  beatmap_id: uuid,
  comment: z.string().max(500).nullish(),
});
export const upsertTeamSheetComfortSchema = z.object({
  player_id: uuid,
  beatmap_id: uuid,
  comfort: z.number().int().min(1).max(10),
});
export const upsertTeamSheetLineupEntrySchema = z.object({
  beatmap_id: uuid,
  beatmapSlot: z.string().min(1).max(32),
  beatmapTitle: z.string().min(1).max(256),
  beatmapArtistName: z.string().max(256).optional(),
  beatmapIndex: z.string().max(32).optional(),
  starter_player_ids: z.array(uuid),
  starter_player_names: z.array(z.string()).optional(),
  substitute_player_ids: z.array(uuid).optional(),
  substitute_player_names: z.array(z.string()).optional(),
});
export const createSheetMetaItemSchema = z.record(z.unknown());

/** Accepts CDN URLs and same-origin `/uploads/...` paths produced by the media service. */
export const imageUrlSchema = z.string().refine(
  (value) => /^https?:\/\/\S+$/i.test(value) || value.startsWith('/'),
  { message: 'Expected an http(s) URL or a relative path' },
);

/** Import osu! scores into a team sheet; accepts normalized games, raw events or a match id. */
export const importTeamSheetScoresSchema = z.object({
  payload: z.unknown().optional(),
  osuMatchId: z.string().min(1).optional(),
  osu_match_id: z.string().min(1).optional(),
  linkOnly: z.boolean().optional(),
  replace: z.boolean().optional().default(false),
  beatmapIds: z.array(uuid).optional(),
  match: z.object({ id: z.union([z.string(), z.number()]) }).optional(),
  games: z.array(z.record(z.unknown())).optional(),
  events: z.array(z.unknown()).optional(),
}).refine(
  (value) => Boolean(
    value.payload
    || value.osuMatchId
    || value.osu_match_id
    || (value.match && value.games)
    || (value.match && value.events),
  ),
  { message: 'payload, osuMatchId, or match+games/events is required' },
);

export const ensureTeamWorkspaceSchema = z.object({ team_id: uuid, slug: z.string().min(1).max(64) });
export const createStandaloneWorkspaceSchema = z.object({
  name: z.string().min(1).max(96),
  team_size: z.number().int().min(1).max(16).default(1),
  team_roster: z.number().int().min(1).max(32).default(1),
  win_condition: editionWinConditionSchema.default('score_v2'),
  default_map_slots: z.array(z.string().min(1).max(16)).optional(),
  qualifier_map_slots: z.array(z.string().min(1).max(16)).optional(),
  appearance: json.optional(),
  invite_user_id: uuid.optional(),
});
export const ensureEditionTeamWorkspaceSchema = z.object({
  edition_id: uuid,
});
export const bulkAddRoundBeatmapsSchema = z.object({ round_id: uuid, beatmap_ids: z.array(uuid).min(1) });
export const patchWorkspacePrepSchema = z.object({ prep: json });
/**
 * General workspace patch. `settings` is deep-merged so rounds/prep/members are
 * never dropped by a partial edit.
 */
export const patchTeamWorkspaceSchema = z.object({
  slug: z.string().min(1).max(64).optional(),
  name: z.string().min(1).max(128).optional(),
  iconUrl: imageUrlSchema.nullable().optional(),
  settings: z.record(z.unknown()).optional(),
}).refine(
  (value) => value.slug !== undefined || value.name !== undefined || value.iconUrl !== undefined || value.settings !== undefined,
  { message: 'at least one workspace field is required' },
);
export const teamUserSchema = z.object({ user_id: uuid });
export const transferCaptainSchema = z.object({ user_id: uuid });
/** Gives or takes back the editor role of a team sheet (generate lineups). */
export const setSheetEditorSchema = z.object({ user_id: uuid, editor: z.boolean() });
export const updateTeamIconSchema = z.object({ iconUrl: imageUrlSchema.nullable() });
export const updateWorkspaceIconSchema = z.object({ iconUrl: imageUrlSchema.nullable() });
export const workspaceInviteSchema = z.object({
  user_id: uuid.optional(),
  discord_id: z.string().min(1).max(32).optional(),
  expiresAt: z.coerce.date().nullish(),
}).refine((value) => Boolean(value.user_id || value.discord_id), {
  message: 'user_id or discord_id is required',
});
export const acceptWorkspaceInviteSchema = z.object({ user_id: uuid });
export const upsertWorkspaceRoundSchema = z.object({
  /** Edition round it follows. Left out on an independent sheet: the server numbers it. */
  round_id: uuid.optional(),
  name: z.string().min(1).max(96).optional(),
  notes: z.string().max(4000).optional(),
});
export const workspaceBeatmapSchema = z.object({ beatmap_id: uuid });
/** Data of a map as the osu! lookup gives it, kept in the sheet when there is no mappool. */
export const workspaceBeatmapMetadataSchema = z.object({
  bpm: z.number().finite().nonnegative(),
  /** Seconds. */
  duration: z.number().finite().nonnegative(),
  starRating: z.number().finite().nonnegative(),
  cs: z.number().finite(),
  ar: z.number().finite(),
  od: z.number().finite(),
  hp: z.number().finite(),
  circles: z.number().finite().nonnegative(),
  sliders: z.number().finite().nonnegative(),
  maxCombo: z.number().finite().nonnegative(),
  songUrl: z.string().url().max(512),
  downloadLink: z.string().url().max(512),
  downloadDirectLink: z.string().url().max(512),
}).partial();
export const updateWorkspaceRoundBeatmapSchema = z.object({
  notes: z.string().max(4000).optional(),
  prep: json.optional(),
  /** Denormalized display fields for Team sheet Map Settings / round lists. */
  title: z.string().max(256).optional(),
  slot: z.string().max(32).optional(),
  cover: z.string().max(512).optional(),
  artist: z.string().max(256).optional(),
  difficulty: z.string().max(128).optional(),
  rankingMetric: z.enum(["score", "score_v2", "accuracy", "combo"]).optional(),
  enableFreeMod: z.boolean().optional(),
});
/** A map straight from osu!, for sheets without an edition (and so without mappools). */
export const addWorkspaceOsuBeatmapSchema = z.object({
  osu_beatmap_id: uuid,
  /** Map of the round this one takes the place of: the same id edits its data. */
  replaces_beatmap_id: uuid.optional(),
  slot: z.string().trim().min(1).max(32),
  title: z.string().max(256).optional(),
  artist: z.string().max(256).optional(),
  difficulty: z.string().max(128).optional(),
  cover: z.string().max(512).optional(),
  beatmapSetId: uuid.optional(),
  mapper: z.string().max(128).optional(),
  mods: z.array(z.string().max(8)).max(12).optional(),
  rankingMetric: beatmapRankingMetricSchema.optional(),
  enableFreeMod: z.boolean().optional(),
  metadata: workspaceBeatmapMetadataSchema.optional(),
});
export const upsertWorkspaceSheetSchema = z.object({
  title: z.string().min(1).max(128).optional(),
  beatmap_ids: z.array(uuid).optional(),
});

export const dateOverridesSchema = z.object({ overrides: json });
export const weeklySlotSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  status: z.enum(['available', 'negotiable']),
});
export const upsertWeeklyAvailabilitySchema = z.object({
  /** Optional; omit / null = global profile availability. */
  edition_id: uuid.nullish(),
  user_id: uuid,
  timezone: z.string().max(64).optional(),
  weekly: z.array(weeklySlotSchema),
});
export const upsertDayOverrideSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slots: z.array(z.object({
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    status: z.enum(['available', 'negotiable', 'unavailable']),
  })),
});
export const calendarQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  viewTimezone: z.string().max(64).optional(),
  edition_id: uuid.optional(),
  user_id: uuid.optional(),
  team_id: uuid.optional(),
  teamSize: z.number().int().positive().optional(),
});

export const scheduleRequestKindSchema = z.enum([
  'qualifier_join',
  'qualifier_propose_lobby',
  'qualifier_switch_lobby',
  'bracket_propose_time',
]);
/** pending → peer_accepted (captains) → approved/rejected (staff). Qualifier kinds skip peer. */
export const scheduleRequestStatusSchema = z.enum([
  'pending',
  'peer_accepted',
  'approved',
  'rejected',
]);
export const createScheduleRequestSchema = z.object({
  edition_id: uuid,
  team_id: uuid.nullish(),
  requested_by: uuid,
  kind: scheduleRequestKindSchema,
  requestedAt: z.coerce.date().nullish(),
  payload: json.default({}),
});
export const resolveScheduleRequestSchema = z.object({
  reviewed_by: uuid.nullish(),
  resolution: json.default({}),
});
export const peerAcceptScheduleRequestSchema = z.object({
  accepted_by: uuid,
  note: z.string().max(500).optional(),
});
export type PeerAcceptScheduleRequestDto = z.infer<typeof peerAcceptScheduleRequestSchema>;

/** Self-serve qualifier lobby join/switch (free core; no staff approval). */
export const joinQualifierLobbySchema = z.object({
  team_id: uuid.optional(),
});
export const switchQualifierLobbySchema = z.object({
  team_id: uuid.optional(),
  from_lobby_id: uuid.optional(),
});

export type CreateMappoolDto = z.infer<typeof createMappoolSchema>;
export type UpdateMappoolDto = z.infer<typeof updateMappoolSchema>;
export type CreateBeatmapDto = z.infer<typeof createBeatmapSchema>;
export type UpdateBeatmapDto = z.infer<typeof updateBeatmapSchema>;
export type MappoolPackJob = z.infer<typeof mappoolPackJobSchema>;
export type UpsertTeamSheetDto = z.infer<typeof upsertTeamSheetSchema>;
export type UpsertWeeklyAvailabilityDto = z.infer<typeof upsertWeeklyAvailabilitySchema>;
export type UpsertDayOverrideDto = z.infer<typeof upsertDayOverrideSchema>;
export type CalendarQueryDto = z.infer<typeof calendarQuerySchema>;
export type CreateScheduleRequestDto = z.infer<typeof createScheduleRequestSchema>;
export type UpsertTeamSheetVoteDto = z.infer<typeof upsertTeamSheetVoteSchema>;
export type UpsertTeamSheetMarkDto = z.infer<typeof upsertTeamSheetMarkSchema>;
export type UpsertTeamSheetCommentDto = z.infer<typeof upsertTeamSheetCommentSchema>;
export type UpsertTeamSheetComfortDto = z.infer<typeof upsertTeamSheetComfortSchema>;
export type UpsertTeamSheetLineupEntryDto = z.infer<typeof upsertTeamSheetLineupEntrySchema>;
export type UpsertWorkspaceSheetDto = z.infer<typeof upsertWorkspaceSheetSchema>;
export type UpdateWorkspaceRoundBeatmapDto = z.infer<typeof updateWorkspaceRoundBeatmapSchema>;
export type UpsertWorkspaceRoundDto = z.infer<typeof upsertWorkspaceRoundSchema>;
export type AddWorkspaceOsuBeatmapDto = z.infer<typeof addWorkspaceOsuBeatmapSchema>;
export type CreateStandaloneWorkspaceDto = z.infer<typeof createStandaloneWorkspaceSchema>;
export type EnsureEditionTeamWorkspaceDto = z.infer<typeof ensureEditionTeamWorkspaceSchema>;
