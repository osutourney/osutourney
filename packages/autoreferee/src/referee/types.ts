import { z } from 'zod';
import { draftScriptPhaseSchema, draftSnapshotSchema, mappoolSlotSchema, type DraftSide } from '../draft/types.js';

export type { DraftSide };

export const lineupModeSchema = z.enum(['strict', 'flexible']);
export type LineupMode = z.infer<typeof lineupModeSchema>;

export const matchFormatSchema = z.enum(['team_match', 'qualifier', 'play_all']);
export type MatchFormat = z.infer<typeof matchFormatSchema>;

export const matchTimersSchema = z.object({
  joinSec: z.number().int().min(1).default(600),
  warmupVoteSec: z.number().int().min(1).default(180),
  warmupPickSec: z.number().int().min(1).default(120),
  downloadReadySec: z.number().int().min(1).default(120),
  downloadGraceSec: z.number().int().min(1).default(120),
  draftActionSec: z.number().int().min(1).default(120),
  rollChoiceSec: z.number().int().min(1).default(120),
  /** After map start (`!mp start`), leave within this window → bot may `!mp abort` (DC only). */
  abortGraceSec: z.number().int().min(0).default(30),
  /**
   * Player `!abort` lag vote window after map start. Independent of `abortGraceSec`
   * (lag may last longer / be noticed late). Default 120s.
   */
  playerLagAbortSec: z.number().int().min(0).default(120),
  /** Ready window after an abort (re-ready). */
  abortReadySec: z.number().int().min(1).default(90),
  /** After qualifier pool runs complete, delay before `!mp close`. */
  qualCloseSec: z.number().int().min(0).max(600).default(60),
  /** Pause duration when a team calls `!timeout` between maps. */
  timeoutSec: z.number().int().min(15).max(600).default(120),
});

export type MatchTimers = z.infer<typeof matchTimersSchema>;

export const matchRulesSchema = z.object({
  format: matchFormatSchema.default('team_match'),
  playersPerSide: z.number().int().min(1).max(8).default(1),
  lineupMode: lineupModeSchema.default('strict'),
  firstTo: z.number().int().min(1).default(3),
  bestOf: z.number().int().min(1).default(5),
  protectsPerTeam: z.number().int().min(0).default(1),
  bansPerTeam: z.number().int().min(0).default(2),
  /** Max `!mp abort` per map (bot + referee). Default 2. */
  maxAbortsPerMap: z.number().int().min(0).max(10).default(2),
  /** Match timeouts (`!timeout`) each team may call between maps. Default 1. */
  timeoutsPerTeam: z.number().int().min(0).max(5).default(1),
  /** How many full non-TB pool passes in qualifier / play_all. */
  qualPoolRuns: z.number().int().min(1).max(20).default(1),
  /** Score multipliers for freemod / HD/HR etc. */
  modMultipliers: z.record(z.number().positive()).optional(),
  draftScript: z.array(draftScriptPhaseSchema).optional(),
  timers: matchTimersSchema.default({}),
  mp: z.object({
    extraSlots: z.number().int().min(0).max(8).default(2),
    teamMode: z.string().default('TeamVS'),
    winCondition: z.string().default('Score'),
  }).default({}),
  optionalTb: z.boolean().default(true),
  /** Teams may vote for and pick warmups before the match. Off → straight to the roll. */
  warmups: z.boolean().default(true),
  /**
   * After captains `!roll`, what the winner gets.
   * `winner_chooses` prompts in chat (default); the other values skip the prompt.
   */
  rollOutcome: z.enum([
    'winner_chooses',
    'winner_first_pick',
    'winner_first_ban',
    'winner_first_protect_ban',
    'higher_seed_chooses',
  ]).default('winner_chooses'),
  /** Players of each tier that a side fields in every map, the tiebreaker included. */
  lineupTiers: z.array(z.object({
    name: z.string().min(1),
    min: z.number().int().min(0).default(0),
    max: z.number().int().min(0).nullable().default(null),
  })).default([]),
  /** Max consecutive picks of the same mod family (NM1→NM2). Omit / 0 = unlimited. */
  maxSameModPickStreak: z.number().int().min(0).max(8).optional(),
  /** Max consecutive bans of the same mod family. Omit / 0 = unlimited. */
  maxSameModBanStreak: z.number().int().min(0).max(8).optional(),
});

export type MatchRules = z.infer<typeof matchRulesSchema>;

export const playerRefSchema = z.object({
  osuId: z.string().min(1),
  username: z.string().min(1).optional(),
  isCaptain: z.boolean().optional(),
  tier: z.string().optional(),
});

export type PlayerRef = z.infer<typeof playerRefSchema>;

export const teamRefSchema = z.object({
  name: z.string().min(1),
  seed: z.number().int().optional(),
  players: z.array(playerRefSchema).default([]),
});

export type TeamRef = z.infer<typeof teamRefSchema>;

export type RefereePhase =
  | 'setup'
  | 'joining'
  | 'warmup_vote'
  | 'warmups'
  | 'roll_choice'
  | 'drafting'
  | 'playing'
  | 'playing_all'
  | 'qual_replay'
  | 'tb_optional'
  | 'tb_mandatory'
  | 'finished'
  | 'forfeit';

export type RefereeStateSnapshot = {
  phase: RefereePhase;
  channel?: string;
  mpId?: string;
  url?: string;
  score: { red: number; blue: number };
  bestOf: number;
  firstTo: number;
  detail?: string;
};

export const autorefSnapshotSchema = z.object({
  phase: z.string().optional(),
  score: z.object({ red: z.number(), blue: z.number() }).optional(),
  mapsPlayed: z.number().int().min(0).optional(),
  qualReplayQueue: z.array(z.record(z.unknown())).optional(),
  detail: z.string().optional(),
  awaitingScoreApply: z.boolean().optional(),
  awaitingScoreSince: z.string().nullish(),
  /** What a new worker needs to go on with a draft that had already started. */
  draft: draftSnapshotSchema.optional(),
  currentSlot: z.string().nullish(),
  mapInProgress: z.boolean().optional(),
  replayAccepted: z.boolean().optional(),
  abortsThisMap: z.number().int().min(0).optional(),
  /** Stopped by `!panic`: people run the room until a staff member gives it back. */
  held: z.boolean().optional(),
  heldBy: z.string().nullish(),
  timeoutsUsed: z.object({ red: z.number(), blue: z.number() }).optional(),
  currentReplay: z.record(z.unknown()).nullish(),
});
export type AutorefSnapshot = z.infer<typeof autorefSnapshotSchema>;

export const createMatchRefereeOptionsSchema = z.object({
  lobbyName: z.string().min(1),
  rules: matchRulesSchema.default({}),
  teams: z.object({
    red: teamRefSchema.optional(),
    blue: teamRefSchema.optional(),
  }).default({}),
  captains: z.object({
    redOsuId: z.string().optional(),
    blueOsuId: z.string().optional(),
  }).optional(),
  mappool: z.object({
    slots: z.array(mappoolSlotSchema).default([]),
  }).default({}),
  /**
   * Edition default ranking metric (standings / score extract).
   * Not the Bancho lobby scoremode (`rules.mp.winCondition`).
   */
  rankingMetric: z.enum(['score', 'accuracy', 'combo', 'score_v2']).optional(),
  streamers: z.array(z.string()).default([]),
  /** Staff who get `!mp addref` and may give the room back to the bot. */
  referees: z.array(z.object({ osuId: z.string().min(1), username: z.string().optional() })).default([]),
  invites: z.array(z.string()).optional(),
  /** Reattach to an existing Bancho MP after worker failover (no `!mp make`). */
  resume: z.object({
    mpId: z.string().min(1),
    channel: z.string().min(1),
    url: z.string().optional(),
    snapshot: autorefSnapshotSchema.optional(),
    /** Staff asked the bot to take the room back, with the score kept by hand meanwhile. */
    takeBack: z.object({ score: z.object({ red: z.number(), blue: z.number() }).optional() }).optional(),
  }).optional(),
});

export type CreateMatchRefereeOptions = z.infer<typeof createMatchRefereeOptionsSchema>;

export type MapScoreLine = {
  osuId: string;
  score: number;
  team?: string;
  username?: string;
  mods?: string[];
  /** Passed through to the host: the engine does not judge with them. */
  accuracy?: number;
  maxCombo?: number;
  statistics?: Record<string, unknown>;
};

/** The osu! game a set of scores comes from. */
export type MapGame = { id?: string; startedAt?: string; finishedAt?: string };

export type RefereeDispatch =
  | { type: 'chat'; user: string; message: string; osuId?: string }
  | { type: 'draft.protect'; slot: string; side?: DraftSide }
  | { type: 'draft.ban'; slot: string; side?: DraftSide }
  | { type: 'draft.pick'; slot: string; side?: DraftSide }
  | { type: 'draft.undo' }
  | { type: 'draft.edit'; kind: 'protect' | 'ban' | 'pick'; index: number; slot: string }
  | { type: 'timeout.grant'; side?: DraftSide }
  | { type: 'continue' }
  | { type: 'warmup.yes'; side?: DraftSide; osuId?: string }
  | { type: 'warmup.no'; side?: DraftSide; osuId?: string }
  | { type: 'warmup.done' }
  | { type: 'roll.choice'; choice: 'first_protect_ban' | 'first_ban' | 'first_pick' }
  | { type: 'roll'; value: number; side?: DraftSide; osuId?: string }
  | { type: 'score.apply'; scores: MapScoreLine[]; game?: MapGame }
  | { type: 'tb.yes' }
  | { type: 'tb.no' }
  | { type: 'replay.yes'; osuId?: string }
  | { type: 'replay.no'; osuId?: string }
  | { type: 'start' }
  | { type: 'panic'; by?: string }
  | { type: 'resume'; by?: string }
  | { type: 'score.set'; red: number; blue: number }
  /** The host saw on osu! that the map in progress had already ended. */
  | { type: 'map.finished' }
  | { type: 'referee_override_start' };
