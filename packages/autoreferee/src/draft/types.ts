import { z } from 'zod';
import { fmRulesSchema, modMultipliersSchema } from '../score/mod-score.js';

export const draftSideSchema = z.enum(['red', 'blue']);
export type DraftSide = z.infer<typeof draftSideSchema>;

export const draftPhaseOrderSchema = z.enum(['abba', 'abab', 'winner_first', 'loser_first', 'fixed']);
export type DraftPhaseOrder = z.infer<typeof draftPhaseOrderSchema>;

/** Who starts a ban phase that comes after maps; mirrors `secondBan.first` of the platform contracts. */
export const banStarterSchema = z.enum([
  'last_map_winner', 'last_map_loser', 'roll_winner', 'roll_loser', 'same', 'reverse',
]);
export type BanStarter = z.infer<typeof banStarterSchema>;

export const draftScriptPhaseSchema = z.discriminatedUnion('type', [
  z.object({
    id: z.string().min(1),
    type: z.literal('protect'),
    countPerSide: z.number().int().min(0).max(8).default(1),
    order: draftPhaseOrderSchema.default('abab'),
    /** Captains send them in private at the same time; `order` does not matter. */
    blind: z.boolean().default(false),
  }),
  z.object({
    id: z.string().min(1),
    /** Each side names maps that the rival's players of `tier` cannot play. */
    type: z.literal('player_ban'),
    tier: z.string().min(1),
    countPerSide: z.number().int().min(0).max(8).default(1),
    order: draftPhaseOrderSchema.default('abab'),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('ban'),
    countPerSide: z.number().int().min(0).max(8).default(1),
    order: draftPhaseOrderSchema.default('abab'),
    /** A second ban phase: who starts it. Sides then alternate and `order` is not used. */
    first: banStarterSchema.optional(),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('pick_play'),
    until: z.union([
      z.object({ kind: z.literal('maps_played'), count: z.number().int().min(1) }),
      z.object({ kind: z.literal('first_to'), n: z.number().int().min(1) }),
    ]),
  }),
]);

export type DraftScriptPhase = z.infer<typeof draftScriptPhaseSchema>;

export const mappoolSlotSchema = z.object({
  slot: z.string().min(1),
  beatmapId: z.string().min(1),
  /** Mode argument of `!mp map`: 0 osu!, 1 taiko, 2 catch, 3 mania. */
  mode: z.number().int().min(0).max(3).optional(),
  mods: z.array(z.string()).default([]),
  /** When true (or mods includes FM), lobby uses `!mp mods Freemod`. */
  freemod: z.boolean().default(false),
  fmRules: fmRulesSchema.optional(),
  /** Score multipliers of this map, over the ones of the match. */
  modMultipliers: modMultipliersSchema.optional(),
  /**
   * Ranking metric for this slot (score / accuracy / combo / score_v2).
   * Independent of Bancho `!mp set` scoremode (`rules.mp.winCondition`).
   */
  rankingMetric: z.enum(['score', 'accuracy', 'combo', 'score_v2']).optional(),
  unbannable: z.boolean().default(false),
  unprotectable: z.boolean().default(false),
  tiebreaker: z.boolean().default(false),
}).transform((slot) => {
  const hasFmToken = slot.mods.some((mod) => {
    const key = mod.replace(/^\+/, '').trim().toUpperCase();
    return key === 'FM' || key === 'FREEMOD';
  });
  return {
    ...slot,
    freemod: slot.freemod || hasFmToken || slot.slot.toUpperCase().startsWith('FM'),
  };
});

export type MappoolSlot = z.infer<typeof mappoolSlotSchema>;

const draftEntrySchema = z.object({
  side: draftSideSchema,
  slot: z.string(),
  beatmapId: z.string(),
  kind: z.enum(['protect', 'ban', 'player_ban', 'pick']),
  /** When it was made (ISO). Missing in snapshots saved before it was kept. */
  at: z.string().optional(),
});
export type DraftEntry = z.infer<typeof draftEntrySchema>;

const draftChoiceSchema = z.enum(['first_protect_ban', 'first_ban', 'first_pick']);

/** Draft progress kept by the host. Private protects are left out: captains send them again. */
export const draftSnapshotSchema = z.object({
  scriptIndex: z.number().int().min(0),
  actionsDoneInPhase: z.number().int().min(0),
  protects: z.array(draftEntrySchema),
  bans: z.array(draftEntrySchema),
  playerBans: z.array(draftEntrySchema),
  picks: z.array(draftEntrySchema),
  log: z.array(z.enum(['protect', 'ban', 'player_ban'])),
  firstPickSide: draftSideSchema.optional(),
  rollWinner: draftSideSchema.optional(),
  choice: draftChoiceSchema.optional(),
  lastMapWinner: draftSideSchema.optional(),
  secondStarter: draftSideSchema.optional(),
});

export type DraftRuntime = {
  script: DraftScriptPhase[];
  scriptIndex: number;
  actionsDoneInPhase: number;
  protects: DraftEntry[];
  bans: DraftEntry[];
  playerBans: DraftEntry[];
  picks: DraftEntry[];
  /** Protects and bans in the order they happened, for `!undo`. */
  log: Exclude<DraftEntry['kind'], 'pick'>[];
  /** Private protects of the current phase, until both sides are in. */
  blind: Record<DraftSide, MappoolSlot[]>;
  score: { red: number; blue: number };
  firstPickSide?: DraftSide;
  rollWinner?: DraftSide;
  choice?: z.infer<typeof draftChoiceSchema>;
  mapsPlayed: number;
  /** Winner of the latest map, when known. */
  lastMapWinner?: DraftSide;
  /** Who made the first ban of a second phase that no result could settle. */
  secondStarter?: DraftSide;
};
