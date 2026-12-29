import { z } from 'zod';
import { messageVersionSchema } from './messaging.js';
import { idSchema } from './ids.js';

/** Captain draft: captains take turns to pick the players of their team. */
export const TEAM_DRAFT_ORDERS = ['snake', 'linear'] as const;
export type TeamDraftOrder = (typeof TEAM_DRAFT_ORDERS)[number];

/** What a turn does when its time runs out. */
export const TEAM_DRAFT_TIMEOUTS = ['best', 'random', 'skip'] as const;
export type TeamDraftTimeout = (typeof TEAM_DRAFT_TIMEOUTS)[number];

/** `review`: every pick is made and staff still have to create the teams. */
export const TEAM_DRAFT_STATUSES = ['setup', 'live', 'paused', 'review', 'completed'] as const;
export type TeamDraftStatus = (typeof TEAM_DRAFT_STATUSES)[number];

export const TEAM_DRAFT_MIN_CAPTAINS = 2;
export const TEAM_DRAFT_MAX_CAPTAINS = 64;

export const teamDraftSettingsSchema = z.object({
  order: z.enum(TEAM_DRAFT_ORDERS).default('snake'),
  timeout: z.enum(TEAM_DRAFT_TIMEOUTS).default('best'),
  pickSeconds: z.number().int().min(15).max(900).default(120),
  /** Players each captain picks, besides the captain. */
  picksPerTeam: z.number().int().min(1).max(31),
});
export type TeamDraftSettings = z.infer<typeof teamDraftSettingsSchema>;

const captainSchema = z.object({
  player_id: idSchema,
  /** Empty: the team takes the name of its captain. */
  teamName: z.string().trim().max(96).default(''),
});

export const saveTeamDraftSchema = teamDraftSettingsSchema.extend({
  name: z.string().trim().min(1).max(80),
  division_id: idSchema.nullable().default(null),
  /** In picking order. */
  captains: z.array(captainSchema).max(TEAM_DRAFT_MAX_CAPTAINS).default([]),
}).refine((draft) => new Set(draft.captains.map((captain) => captain.player_id)).size === draft.captains.length, {
  path: ['captains'], message: 'Repeated captain',
});
export type SaveTeamDraftDto = z.infer<typeof saveTeamDraftSchema>;

/** Stored in `team_drafts.seats`; its position is the picking order. */
export const teamDraftSeatsSchema = z.array(captainSchema.extend({ team_id: idSchema.nullable().default(null) }));
export type TeamDraftSeats = z.infer<typeof teamDraftSeatsSchema>;

export const teamDraftPickSchema = z.object({
  player_id: idSchema,
  /** Pick the captain is answering: a late click never spends the next turn. */
  number: z.number().int().min(0),
});
export type TeamDraftPickDto = z.infer<typeof teamDraftPickSchema>;

/** Staff puts a free player in the seat of a captain who can no longer be one. */
export const teamDraftCaptainSchema = z.object({
  seat: z.number().int().min(0),
  player_id: idSchema,
});
export type TeamDraftCaptainDto = z.infer<typeof teamDraftCaptainSchema>;

export const teamDraftActionSchema = z.enum(['shuffle', 'start', 'pause', 'resume', 'undo', 'finish']);
export type TeamDraftAction = z.infer<typeof teamDraftActionSchema>;

/** Turn job: whether the turn is really over is read from the draft itself. */
export const teamDraftTurnJobSchema = z.object({ v: messageVersionSchema, draft_id: idSchema.nullable().default(null) });
export type TeamDraftTurnJob = z.infer<typeof teamDraftTurnJobSchema>;

/** Why the captain on turn cannot take a player. */
export type TeamDraftBlock = 'TEAM_FULL' | 'TIER_FULL' | 'TIER_NEEDED';

export type TeamDraftPlayer = {
  id: number;
  user_id: number;
  username: string;
  osuId: string | null;
  avatarUrl: string | null;
  country: string | null;
  rank: number | null;
  bws: number | null;
  rating: number | null;
  tier: string | null;
};

export type TeamDraftSeatView = {
  seat: number;
  teamName: string;
  team_id: number | null;
  /** `null` when the captain is no longer registered. */
  captain: TeamDraftPlayer | null;
  /** The captain can no longer pick (gone, disqualified or in another team): staff may replace them. */
  captainBlocked: boolean;
};

export type TeamDraftPickView = {
  number: number;
  round: number;
  seat: number;
  /** `null`: the turn was skipped. */
  player: TeamDraftPlayer | null;
  auto: boolean;
};

export type TeamDraftView = TeamDraftSettings & {
  id: number;
  edition_id: number;
  name: string;
  status: TeamDraftStatus;
  division: { id: number; name: string } | null;
  seats: TeamDraftSeatView[];
  picks: TeamDraftPickView[];
  /** Seat of every pick, from the first to the last. */
  sequence: number[];
  turn: {
    number: number;
    round: number;
    seat: number;
    /** `null` while paused. */
    endsAt: string | null;
    remainingSeconds: number;
  } | null;
  /** Free players, the best first. `block` is for the captain on turn. */
  pool: Array<TeamDraftPlayer & { block: TeamDraftBlock | null }>;
  /** Clock of the server, so every screen counts down the same. */
  serverNow: string;
};

export type TeamDraftSummary = {
  id: number;
  name: string;
  status: TeamDraftStatus;
  division: { id: number; name: string } | null;
};
