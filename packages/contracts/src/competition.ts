import { z } from 'zod';
import { messageVersionSchema } from './messaging.js';
import { idSchema, optionalDate } from './ids.js';
import { tierBanSchema } from './roster-rules.js';

const uuid = idSchema;
const jsonRecord = z.record(z.unknown());

/** Archived round codes used by Structure planner templates. */
export const roundCodeSchema = z.enum([
  'qualifiers', 'groups', 'ro64', 'ro32', 'ro16', 'qf', 'sf', 'f', 'gf',
]);
export const roundTypeSchema = z.enum(['qualifiers', 'groups', 'bracket']);
export const roundScoringModeSchema = z.enum(['best_game', 'sum', 'average']);

/** Qualifier seeding formulas (osu wiki common seeding methods). */
export const seedingMethodSchema = z.enum([
  'average_score',
  'cumulative_score',
  'sum_of_placements',
  'average_placement',
  'percent_max',
  'percent_difference',
  'z_sum',
  'z_percentile',
  'zipf',
]);
export type SeedingMethod = z.infer<typeof seedingMethodSchema>;

export const createRoundSchema = z.object({
  /** Legacy phase reference; V1 brackets are attached to a division. */
  phase_id: uuid.nullish(),
  division_id: uuid.nullish(),
  index: z.number().int().nonnegative(),
  name: z.string().min(1).max(96),
  startsAt: optionalDate,
  endsAt: optionalDate,
  settings: jsonRecord.default({}),
});
/** Moving it is fine; leaving it without a division would take it out of every edition. */
export const updateRoundSchema = createRoundSchema.omit({ phase_id: true, division_id: true }).partial()
  .extend({ division_id: uuid.optional() });

export const createBracketSchema = z.object({
  phase_id: uuid.nullish(),
  division_id: uuid.nullish(),
  name: z.string().min(1).max(96),
  type: z.string().min(1).max(32),
  state: jsonRecord.default({}),
});
export const updateBracketSchema = createBracketSchema.omit({ phase_id: true, division_id: true }).partial()
  .extend({ division_id: uuid.optional() });
export const createBracketNodeSchema = z.object({
  bracket_id: uuid,
  round_id: uuid.nullish(),
  index: z.number().int().nonnegative(),
  next_node_id: uuid.nullish(),
  loser_next_node_id: uuid.nullish(),
  state: jsonRecord.default({}),
});
export const advanceBracketNodeSchema = z.object({ winner_team_id: uuid });

export const createLobbySchema = z.object({
  edition_id: uuid,
  round_id: uuid.nullish(),
  division_id: uuid.nullish(),
  name: z.string().min(1).max(96),
  /** The osu! multiplayer match: its number, or the `#mp_<number>` channel name. */
  externalId: z.string().max(64).regex(/^(#?mp_)?\d+$/i).nullish(),
  status: z.string().min(1).max(24).default('scheduled'),
  scheduledAt: optionalDate,
  startedAt: optionalDate,
  endedAt: optionalDate,
  settings: jsonRecord.default({}),
});
export const updateLobbySchema = createLobbySchema.omit({ edition_id: true }).partial();
export const assignLobbyRoleSchema = z.object({
  user_id: uuid,
  /** Puts the person first in the role; the rest stay as substitutes. */
  primary: z.boolean().optional(),
});
/** Body of `PUT matches/:id/teams`. */
/** A person assigned to this lobby and to others that overlap it. */
export type StaffConflict = { lobby_id: number; user_id: number; others: string[] };

export const setMatchTeamsSchema = z.object({ home_team_id: uuid.nullable(), away_team_id: uuid.nullable() });
export type SetMatchTeamsDto = z.infer<typeof setMatchTeamsSchema>;
/** Staff add/remove a team on a qualifier lobby (`settings.team_ids`). */
export const lobbyTeamMutationSchema = z.object({ team_id: uuid });
export const lobbyRoleSchema = z.enum(['referee', 'streamer', 'caster']);
export const forfeitSideSchema = z.enum(['home', 'away']);
export const lobbyForfeitSchema = z.object({
  winner_team_id: uuid.optional(),
  side: forfeitSideSchema.optional(),
}).refine((value) => Boolean(value.winner_team_id || value.side), {
  message: 'winner_team_id or side is required',
});
export const bracketNodeForfeitSchema = z.object({ side: forfeitSideSchema });
export const patchBracketNodeSchema = z.object({
  state: jsonRecord.default({}),
  round_id: uuid.nullish(),
  next_node_id: uuid.nullish(),
  loser_next_node_id: uuid.nullish(),
});
export const scheduleLobbySchema = z.object({ scheduledAt: z.coerce.date() });

/** Pro auto-schedule / free qualifier lobby grid (Go autoschedule parity). */
const autoScheduleBodyObjectSchema = z.object({
  round_id: uuid.optional(),
  window_hours: z.number().int().positive().max(24 * 30).optional(),
  /** Convenience alias: days × 24 → window_hours when window_hours omitted. */
  days: z.number().int().positive().max(30).optional(),
  step_minutes: z.number().int().positive().max(24 * 60).optional(),
  gap_minutes: z.number().int().positive().max(24 * 60).optional(),
  /** Absolute grid window (preferred for host-driven qualifier generation). */
  window_start: z.coerce.date().optional(),
  window_end: z.coerce.date().optional(),
  overwrite: z.boolean().optional(),
  include_past: z.boolean().optional(),
  dry_run: z.boolean().optional(),
  negotiable_weight: z.number().positive().max(1).optional(),
});

function refineScheduleWindow<T extends {
  window_start?: Date;
  window_end?: Date;
}>(value: T, ctx: z.RefinementCtx) {
  if (value.window_start && value.window_end && !(value.window_end.getTime() > value.window_start.getTime())) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'window_end must be after window_start',
      path: ['window_end'],
    });
  }
}

export const autoScheduleBodySchema = autoScheduleBodyObjectSchema.superRefine(refineScheduleWindow);
export const generateQualifierLobbiesBodySchema = autoScheduleBodyObjectSchema.pick({
  overwrite: true,
  include_past: true,
  dry_run: true,
  days: true,
  step_minutes: true,
  window_hours: true,
  window_start: true,
  window_end: true,
}).superRefine(refineScheduleWindow);

/** Automatic bracket generation (nodes + sync/async lobbies) for an edition. */
export const generateBracketBodySchema = z.object({
  round_id: uuid.optional(),
  mode: z.enum(['sync', 'async']).optional(),
  force: z.boolean().optional(),
  create_lobbies: z.boolean().optional(),
  /** Rebuild only this division's bracket following the automatic rules. */
  division_id: uuid.optional(),
});

export const ensureNodeLobbiesBodySchema = z.object({
  mode: z.enum(['sync', 'async']).optional(),
});

export const ensureMatchSchema = z.object({
  home_team_id: uuid.nullish(),
  away_team_id: uuid.nullish(),
  bracket_node_id: uuid.nullish(),
  bestOf: z.number().int().positive().nullish(),
  scheduledAt: optionalDate,
});

export const updateMatchSchema = z.object({
  home_team_id: uuid.nullish(),
  away_team_id: uuid.nullish(),
  winner_team_id: uuid.nullish(),
  bracket_node_id: uuid.nullish(),
  status: z.string().min(1).max(24).optional(),
  bestOf: z.number().int().positive().nullish(),
  scheduledAt: optionalDate,
  startedAt: optionalDate,
  endedAt: optionalDate,
  result: jsonRecord.optional(),
});

export const upsertTeamScoreSchema = z.object({
  match_id: uuid,
  team_id: uuid,
  score: z.number().int().nonnegative(),
  won: z.boolean().default(false),
  details: jsonRecord.default({}),
});
export const upsertMatchScoreSchema = z.object({
  match_id: uuid,
  beatmap_id: uuid.nullish(),
  index: z.number().int().nonnegative(),
  team_id: uuid.nullish(),
  score: z.number().int().nonnegative(),
  mods: z.array(z.unknown()).default([]),
  won: z.boolean().default(false),
  details: jsonRecord.default({}),
});
export const upsertPlayerScoreSchema = z.object({
  match_score_id: uuid,
  player_id: uuid,
  score: z.number().int().nonnegative(),
  accuracy: z.number().int().nonnegative().nullish(),
  combo: z.number().int().nonnegative().nullish(),
  statistics: jsonRecord.default({}),
});
/**
 * Staff override of a persisted player score — never re-multiplied.
 * Sets `statistics.staffOverride: true`.
 */
export const patchPlayerScoreOverrideSchema = z.object({
  score: z.number().int().nonnegative(),
  accuracy: z.number().int().nonnegative().nullish(),
  combo: z.number().int().nonnegative().nullish(),
  statistics: jsonRecord.optional(),
});
export type PatchPlayerScoreOverrideDto = z.infer<typeof patchPlayerScoreOverrideSchema>;

const osuPlayerScoreSchema = z.object({
  user_id: z.union([z.string(), z.number()]).transform(String),
  score: z.number().int().nonnegative(),
  accuracy: z.number().nonnegative().optional(),
  max_combo: z.number().int().nonnegative().optional(),
  statistics: jsonRecord.optional(),
  mods: z.array(z.unknown()).optional(),
});
const osuGameSchema = z.object({
  id: z.union([z.string(), z.number()]),
  beatmap_id: z.union([z.string(), z.number()]).optional(),
  scores: z.array(osuPlayerScoreSchema),
  mods: z.array(z.unknown()).optional(),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
});
export const osuMatchPayloadSchema = z.object({
  match: z.object({ id: z.union([z.string(), z.number()]) }),
  games: z.array(osuGameSchema),
});

/** Nest client-mapped import: normalized games, raw events JSON, or match id. */
export const importScoresRequestSchema = z.object({
  payload: z.unknown().optional(),
  osuMatchId: z.string().min(1).optional(),
  osu_match_id: z.string().min(1).optional(),
  linkOnly: z.boolean().optional(),
  match: z.object({ id: z.union([z.string(), z.number()]) }).optional(),
  games: z.array(osuGameSchema).optional(),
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

export const banchoInviteSchema = z.object({
  player_id: uuid.optional(),
  playerId: uuid.optional(),
}).refine((value) => Boolean(value.player_id ?? value.playerId), {
  message: 'player_id is required',
}).transform((value) => ({ player_id: (value.player_id ?? value.playerId)! }));

export const draftModeSchema = z.enum(['manual', 'auto']);
export const draftSideSchema = z.enum(['red', 'blue']);
export const draftOrderSchema = z.enum(['abba', 'abab', 'winner_first', 'loser_first', 'fixed']);
export type DraftOrder = z.infer<typeof draftOrderSchema>;
/**
 * Who starts the second ban phase: by the result of the map played just before it, by the roll, or
 * relative to who started the first ban phase.
 */
export const secondBanFirstSchema = z.enum([
  'last_map_winner', 'last_map_loser', 'roll_winner', 'roll_loser', 'same', 'reverse',
]);
export type SecondBanFirst = z.infer<typeof secondBanFirstSchema>;
/** A ban phase after `afterPicks` maps are picked and played; sides alternate, picks then go on. */
export const secondBanSchema = z.object({
  afterPicks: z.number().int().min(1).max(12),
  bansPerTeam: z.number().int().min(1).max(4),
  first: secondBanFirstSchema,
});
export type SecondBan = z.infer<typeof secondBanSchema>;
export const draftRollChoiceSchema = z.object({
  choice: z.enum(['first_pick', 'second_pick', 'first_protect_ban', 'second_protect_ban']),
});
/** Maps the pool forbids to ban/protect and the tiebreaker map (beatmap ids as strings). */
export const draftLocksSchema = z.object({
  unbannable: z.array(z.string()).default([]),
  unprotectable: z.array(z.string()).default([]),
  tiebreaker: z.string().optional(),
});
export const draftRulesSchema = z.object({
  bansPerTeam: z.number().int().min(0).max(8).optional(),
  protectsPerTeam: z.number().int().min(0).max(4).optional(),
  firstPick: z.enum(['roll', 'red', 'blue']).optional(),
  bestOf: z.number().int().min(1).max(13).optional(),
  firstTo: z.number().int().min(1).max(7).optional(),
  protectOrder: draftOrderSchema.optional(),
  banOrder: draftOrderSchema.optional(),
  /** @deprecated Prefer maxSameMod*Streak; kept for legacy JSON. */
  doublePick: z.boolean().optional(),
  /** @deprecated Prefer maxSameMod*Streak; kept for legacy JSON. */
  doubleBan: z.boolean().optional(),
  maxSameModPickStreak: z.number().int().min(1).max(8).optional(),
  maxSameModBanStreak: z.number().int().min(1).max(8).optional(),
  tiebreaker: z.boolean().optional(),
  playersPerSide: z.number().int().min(1).max(8).optional(),
  lineupMode: z.enum(['strict', 'flexible']).optional(),
  secondBan: secondBanSchema.optional(),
});

export const rollOutcomeSchema = z.enum([
  'winner_chooses',
  'winner_first_pick',
  'winner_first_ban',
  'winner_first_protect_ban',
  /** No roll: the better seed chooses. Without seeds the captains roll. */
  'higher_seed_chooses',
]);
export type RollOutcome = z.infer<typeof rollOutcomeSchema>;

/** Round-level draft script for `@osutourney/autoreferee` (stored in rounds.settings.draft). */
export const roundDraftSettingsSchema = z.object({
  preset: z.enum(['classic', 'custom']).default('classic'),
  draftScript: z.array(z.record(z.unknown())).optional(),
  firstTo: z.number().int().min(1).max(7).optional(),
  bestOf: z.number().int().min(1).max(13).optional(),
  protectsPerTeam: z.number().int().min(0).max(4).optional(),
  bansPerTeam: z.number().int().min(0).max(8).optional(),
  /** @deprecated Prefer maxSameMod*Streak; kept for legacy JSON. */
  doublePick: z.boolean().optional(),
  /** @deprecated Prefer maxSameMod*Streak; kept for legacy JSON. */
  doubleBan: z.boolean().optional(),
  maxSameModPickStreak: z.number().int().min(1).max(8).optional(),
  maxSameModBanStreak: z.number().int().min(1).max(8).optional(),
  protectOrder: draftOrderSchema.optional(),
  banOrder: draftOrderSchema.optional(),
  /** Captains send their protects to the referee in private; both are shown at once. */
  blindProtects: z.boolean().optional(),
  /** `null`: this round has none, even if the edition does. */
  tierBan: tierBanSchema.nullable().optional(),
  /** `null`: this round has none, even if the edition does. */
  secondBan: secondBanSchema.nullable().optional(),
});
export type RoundDraftSettings = z.infer<typeof roundDraftSettingsSchema>;

/**
 * Full per-round match overrides (stored in rounds.settings).
 * Cascade for Bancho: lobby → round settings → edition match_rules → classic.
 */
export const roundMatchSettingsSchema = z.object({
  format: z.enum(['team_match', 'qualifier', 'play_all']).optional(),
  /** Planner template code (qualifiers…gf). */
  code: roundCodeSchema.or(z.string().min(1).max(16)).optional(),
  type: roundTypeSchema.optional(),
  /** Losers rounds: winners round they share mappool, best of and dates with. */
  stageCode: roundCodeSchema.optional(),
  /** Losers rounds: staff set their own mappool, rules and dates. */
  stageOverride: z.boolean().optional(),
  playersPerSide: z.number().int().min(1).max(8).optional(),
  lineupMode: z.enum(['strict', 'flexible']).optional(),
  draft: roundDraftSettingsSchema.optional(),
  timers: z.record(z.number()).optional(),
  mp: z.record(z.unknown()).optional(),
  /** Teams may pick warmups before the match (default on). */
  warmups: z.boolean().optional(),
  maxAbortsPerMap: z.number().int().min(0).max(10).optional(),
  /** Optional tiebreaker map at the end of a tied match (default on). */
  optionalTb: z.boolean().optional(),
  /** Free text with the roll rules shown to teams and referees (sheet: roll rules). */
  /** @deprecated Prefer rollOutcome; free-text is ignored by Autoreferee. */
  rollRules: z.string().max(2000).optional(),
  rollOutcome: rollOutcomeSchema.optional(),
  modMultipliers: z.record(z.number().positive()).optional(),
  qualPoolRuns: z.number().int().min(1).max(20).optional(),
  /** Archived alias for qualifier pool attempts. */
  poolAttempts: z.number().int().min(1).max(20).optional(),
  scoringMode: roundScoringModeSchema.optional(),
  /** Qualifier seeding formula (wiki methods); independent of Bancho MP scoremode. */
  seedingMethod: seedingMethodSchema.optional(),
  qualCloseSec: z.number().int().min(0).max(600).optional(),
  mappool_id: idSchema.optional(),
  enabled: z.boolean().optional(),
  /**
   * Site visibility for this round's statistics.
   * Legacy `hidden` / `staff` normalize to `private`.
   */
  statsVisibility: z.preprocess(
    (value) => {
      if (value === undefined || value === null || value === '') return undefined;
      return normalizeRoundStatsVisibility(value);
    },
    z.enum(['private', 'public']).optional(),
  ),
  teamsPerLobby: z.number().int().min(1).max(16).optional(),
  requireFullRosterPerGame: z.boolean().optional(),
  /** Per-field override of edition `match_rules.broadcast` (omit = inherit). */
  broadcast: z
    .object({
      streamTitle: z.string().max(500).optional(),
      announcement: z.string().max(2000).optional(),
      startingSoon: z.string().max(1000).optional(),
    })
    .partial()
    .optional(),
}).passthrough();
export type RoundMatchSettings = z.infer<typeof roundMatchSettingsSchema>;

/** A round counts for players and the public site unless staff turned it off. */
export function isRoundActive(settings: unknown): boolean {
  return (settings as { enabled?: unknown } | null | undefined)?.enabled !== false;
}

export type RoundStatsVisibility = 'private' | 'public';

/** Legacy `hidden` / `staff` → private; missing/unknown → private. */
export function normalizeRoundStatsVisibility(value: unknown): RoundStatsVisibility {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'public') return 'public';
  return 'private';
}

export function isRoundStatsPublic(value: unknown): boolean {
  return normalizeRoundStatsVisibility(value) === 'public';
}

/** Hosts/co-hosts (`manageAll`) may preview private round stats on the public site. */
export function canViewRoundStatsOnSite(
  visibility: unknown,
  viewerHasManageAll: boolean,
): boolean {
  if (isRoundStatsPublic(visibility)) return true;
  return viewerHasManageAll;
}

/**
 * Qualifier → bracket advancement (the bracket is seeded once the whole round is
 * final). Who advances is always top N by seed ranking
 * after pool runs (`type: 'top_n'`). `none` is legacy; new edits always use top_n.
 */
export const advancementSettingsSchema = z.object({
  type: z.enum(['top_n', 'none']).default('top_n'),
  topN: z.number().int().min(1).optional(),
  /** @deprecated Seeds apply when the round is final; kept for stored JSON. */
  autoApplyAfterSec: z.number().int().min(0).max(604_800).optional(),
  /** @deprecated The division bracket is always the target; kept for stored JSON. */
  bracketId: idSchema.optional(),
  /** @deprecated See `bracketId`. */
  roundId: idSchema.optional(),
});
export type AdvancementSettings = z.infer<typeof advancementSettingsSchema>;

/** Staff close a qualifier round with the teams that played, or reopen it. */
export const finalizeQualifierRoundSchema = z.object({ closed: z.boolean().default(true) });

/** Staff (or players when edition allows) toggle for lobby autoreferee. */
export const lobbyAutorefereeSchema = z.object({
  enabled: z.boolean(),
  /** When enabling, also enqueue `start_auto_ref` on the Bancho worker. Default true. */
  start: z.boolean().optional(),
});
export type LobbyAutorefereeInput = z.infer<typeof lobbyAutorefereeSchema>;

/** Edition defaults passed into autoreferee (editions.settings.match_rules). */
export const editionMatchRulesSchema = z.object({
  format: z.enum(['team_match', 'qualifier', 'play_all']).default('team_match'),
  playersPerSide: z.number().int().min(1).max(8).default(1),
  lineupMode: z.enum(['strict', 'flexible']).default('strict'),
  timers: z.record(z.number()).optional(),
  mp: z.record(z.unknown()).optional(),
  /** Teams may pick warmups before the match (default on). */
  warmups: z.boolean().optional(),
  maxAbortsPerMap: z.number().int().min(0).max(10).optional(),
  /** Match timeouts each team may call; 0 disables them. */
  timeoutsPerTeam: z.number().int().min(0).optional(),
  optionalTb: z.boolean().optional(),
  /** @deprecated Prefer rollOutcome; free-text is ignored by Autoreferee. */
  rollRules: z.string().max(2000).optional(),
  rollOutcome: rollOutcomeSchema.optional(),
  draft: roundDraftSettingsSchema.optional(),
  streamers: z.array(z.string()).optional(),
  /** Score multipliers for freemod / HD/HR etc. Shared with import path. */
  modMultipliers: z.record(z.number().positive()).optional(),
  /** How many full pool runs in qualifier / play_all before close. */
  qualPoolRuns: z.number().int().min(1).max(20).optional(),
  qualCloseSec: z.number().int().min(0).max(600).optional(),
  advancement: advancementSettingsSchema.optional(),
  /**
   * Broadcast paste templates (stream title / Discord announce / starting-soon).
   * Round and match/lobby may override per field; empty = inherit / built-in default.
   */
  broadcast: z
    .object({
      streamTitle: z.string().max(500).optional(),
      announcement: z.string().max(2000).optional(),
      startingSoon: z.string().max(1000).optional(),
    })
    .partial()
    .optional(),
  /** Fields of the results message staff reworded. */
});
export type EditionMatchRules = z.infer<typeof editionMatchRulesSchema>;
export const startDraftSchema = z.object({
  mode: draftModeSchema.default('manual'),
  mappool_id: uuid.optional(),
  rules: draftRulesSchema.optional(),
  guild_id: z.string().min(1).max(32).optional(),
});
export const draftRollSchema = z.object({
  red: z.number().int().min(0).max(100),
  blue: z.number().int().min(0).max(100),
});
export const draftMapActionSchema = z.object({
  side: draftSideSchema,
  /** osu! beatmap id (numeric string) or internal beatmap UUID */
  beatmap_id: z.string().min(1).max(64),
  slot: z.string().min(1).max(16).optional(),
});
export const draftPlaySchema = z.object({ winner: draftSideSchema });
/** Fixes a done draft entry (`index` within its protect, ban or pick list) without undoing later ones. */
export const draftEditSchema = z.object({
  type: z.enum(['protect', 'ban', 'pick']),
  index: z.number().int().min(0).max(40),
  beatmap_id: z.string().min(1).max(64).optional(),
  slot: z.string().min(1).max(16).optional(),
  /** Played picks only: who really won the map. */
  winner: draftSideSchema.optional(),
}).refine((value) => value.beatmap_id !== undefined || value.winner !== undefined, {
  message: 'Nothing to change',
});
/** Async series: one shared draft per bracket node, played in both lobbies. */
export const startSeriesDraftSchema = z.object({
  mappool_id: uuid.optional(),
  rules: draftRulesSchema.optional(),
  locks: draftLocksSchema.optional(),
});
export const seriesTiebreakerSchema = z.object({ beatmap_id: z.string().min(1).max(64) });
/** `winner: null` clears a manual decision so the suggestion from the lobby scores applies again. */
export const confirmSeriesMapSchema = z.object({
  index: z.number().int().min(0).max(40),
  winner: draftSideSchema.nullable(),
});
export const draftScoreSchema = z.object({
  red: z.number().int().min(0),
  blue: z.number().int().min(0),
});
export const draftSidesSchema = z.object({
  red_team_id: uuid,
  blue_team_id: uuid,
});
export const banchoAddrefSchema = z.object({
  osu_id: z.string().min(1).max(32).optional(),
  username: z.string().min(1).max(32).optional(),
}).refine((value) => Boolean(value.osu_id || value.username), {
  message: 'osu_id or username is required',
});
export const banchoFailoverSchema = z.object({
  worker_id: z.string().min(1).max(128).optional(),
});

export const competitionImportJobSchema = z.object({
  v: messageVersionSchema,
  event_id: z.string().min(1),
  lobby_id: uuid,
  payload: z.union([osuMatchPayloadSchema, z.record(z.unknown())]),
});

/** Lobby-worker commands (affinity sticky). Engine = `@osutourney/autoreferee`. */
export const banchoLobbyCommandTypeSchema = z.enum([
  'start_auto_ref',
  /** Stop the live FSM without `!mp close` so staff can continue manually. */
  'stop_auto_ref',
  'invite_player',
  'referee_dispatch',
  'failover_resume',
  /** Reserved no-ops accepted by the Bancho host. */
  'handle_irc_event',
  'tick',
  /** IRC gateway commands routed through the owning worker's session. */
  'create_lobby',
  'set_map',
  'start_match',
  'close_lobby',
  'announce',
  'addref',
  'inspect_ready',
]);

/** IRC gateway commands (single connection). */
export const banchoIrcCommandTypeSchema = z.enum([
  'invite_player',
  'create_lobby',
  'set_map',
  'start_match',
  'close_lobby',
  'announce',
  'addref',
  'inspect_ready',
]);

export const banchoIrcEventTypeSchema = z.enum([
  'irc_chat',
  'match_finished',
  'player_joined',
  'lobby_created',
  'invite_result',
  'addref_result',
  'ready_inspect_result',
]);

/** BullMQ job dedupe keys stay opaque strings (not DB bigint ids). */
const banchoEventIdSchema = z.string().min(1);

export const banchoLobbyCommandSchema = z.object({
  v: messageVersionSchema,
  event_id: banchoEventIdSchema,
  type: banchoLobbyCommandTypeSchema,
  lobby_id: uuid,
  /** Edition-scoped IRC session that owns this lobby. */
  accountKey: z.string().min(1).optional(),
  payload: jsonRecord.default({}),
});

export const banchoIrcCommandSchema = z.object({
  v: messageVersionSchema,
  event_id: banchoEventIdSchema,
  type: banchoIrcCommandTypeSchema,
  lobby_id: uuid,
  /** Edition-scoped IRC session that owns this lobby. */
  accountKey: z.string().min(1).optional(),
  payload: jsonRecord.default({}),
});

export const banchoIrcEventSchema = z.object({
  event_id: banchoEventIdSchema,
  type: banchoIrcEventTypeSchema,
  lobby_id: uuid.optional(),
  channel: z.string().min(1).optional(),
  mpId: z.string().min(1).optional(),
  payload: jsonRecord.default({}),
  occurredAt: z.string().datetime().optional(),
});

export type BanchoLobbyCommand = z.infer<typeof banchoLobbyCommandSchema>;
export type BanchoIrcCommand = z.infer<typeof banchoIrcCommandSchema>;
export type BanchoIrcEvent = z.infer<typeof banchoIrcEventSchema>;


export const createRefereeReleaseSchema = z.object({
  match_id: uuid,
  referee_id: uuid.nullish(),
  status: z.string().min(1).max(24).default('draft'),
  payload: jsonRecord.default({}),
  releasedAt: optionalDate,
  notes: z.string().nullish(),
});
export const updateRefereeReleaseSchema = createRefereeReleaseSchema.omit({ match_id: true }).partial();

export type CreateRoundDto = z.infer<typeof createRoundSchema>;
export type UpdateRoundDto = z.infer<typeof updateRoundSchema>;
export type CreateBracketDto = z.infer<typeof createBracketSchema>;
export type UpdateBracketDto = z.infer<typeof updateBracketSchema>;
export type CreateBracketNodeDto = z.infer<typeof createBracketNodeSchema>;
export type PatchBracketNodeDto = z.infer<typeof patchBracketNodeSchema>;
export type CreateLobbyDto = z.infer<typeof createLobbySchema>;
export type UpdateLobbyDto = z.infer<typeof updateLobbySchema>;
export type EnsureMatchDto = z.infer<typeof ensureMatchSchema>;
export type UpdateMatchDto = z.infer<typeof updateMatchSchema>;
export type UpsertTeamScoreDto = z.infer<typeof upsertTeamScoreSchema>;
export type UpsertMatchScoreDto = z.infer<typeof upsertMatchScoreSchema>;
export type UpsertPlayerScoreDto = z.infer<typeof upsertPlayerScoreSchema>;
export type OsuMatchPayload = z.infer<typeof osuMatchPayloadSchema>;
export type ImportScoresRequest = z.infer<typeof importScoresRequestSchema>;
export type BanchoInviteDto = z.infer<typeof banchoInviteSchema>;
export type LobbyTeamMutationDto = z.infer<typeof lobbyTeamMutationSchema>;
export type CompetitionImportJob = z.infer<typeof competitionImportJobSchema>;
export type StartDraftDto = z.infer<typeof startDraftSchema>;
export type StartSeriesDraftDto = z.infer<typeof startSeriesDraftSchema>;
export type ConfirmSeriesMapDto = z.infer<typeof confirmSeriesMapSchema>;
export type DraftLocksDto = z.infer<typeof draftLocksSchema>;
export type CreateRefereeReleaseDto = z.infer<typeof createRefereeReleaseSchema>;
export type UpdateRefereeReleaseDto = z.infer<typeof updateRefereeReleaseSchema>;
export type LobbyRole = z.infer<typeof lobbyRoleSchema>;
export type ForfeitSide = z.infer<typeof forfeitSideSchema>;
export type ScheduleLobbyDto = z.infer<typeof scheduleLobbySchema>;
export type LobbyForfeitDto = z.infer<typeof lobbyForfeitSchema>;
export type AutoScheduleBody = z.infer<typeof autoScheduleBodySchema>;
export type GenerateQualifierLobbiesBody = z.infer<typeof generateQualifierLobbiesBodySchema>;
