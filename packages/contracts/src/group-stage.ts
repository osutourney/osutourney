import { z } from 'zod';

/** Where a place of the group goes: winners or losers side of the bracket, or eliminated. */
export const groupDestinationSchema = z.enum(['winners', 'losers', 'out']);

/** Applied in order after matches won. */
export const groupTiebreakerSchema = z.enum(['map_diff', 'maps_won', 'head_to_head']);

export type GroupTiebreaker = z.infer<typeof groupTiebreakerSchema>;

export const DEFAULT_GROUP_TIEBREAKERS: GroupTiebreaker[] = ['map_diff', 'head_to_head'];

export const MAX_GROUPS = 26;

/** Groups of one category (Challenger, Contender…). Pools take consecutive seeds, best first. */
export const groupPoolSchema = z.object({
  name: z.string().trim().max(32).default(''),
  groups: z.number().int().min(1).max(MAX_GROUPS),
  /** Teams per group. */
  size: z.number().int().min(2).max(16),
  /** Destination of the 1st, 2nd… place. Places without one are eliminated. */
  places: z.array(groupDestinationSchema).max(16).default([]),
});

export const groupStageConfigSchema = z.object({
  pools: z.array(groupPoolSchema).min(1).max(8),
  /** `snake` by seed, `pots` at random within each pot, `manual` placed by staff. */
  draw: z.enum(['snake', 'pots', 'manual']).default('snake'),
  tiebreakers: z.array(groupTiebreakerSchema).max(3).default(DEFAULT_GROUP_TIEBREAKERS)
    .refine((list) => new Set(list).size === list.length, 'Repeated tiebreaker'),
  /** Maps credited to the winner of a forfeit; the maps needed to win when empty. */
  forfeitMaps: z.number().int().min(0).max(20).nullish(),
}).refine((config) => config.pools.reduce((sum, pool) => sum + pool.groups, 0) <= MAX_GROUPS, 'Too many groups');

/** Staff saves the groups by hand, or draws them again when `groups` is missing. */
export const groupDrawSchema = z.object({
  groups: z.array(z.array(z.number().int().positive()).max(64)).max(MAX_GROUPS).optional(),
});

/** Closes the group stage and seeds the bracket, or opens it again. */
export const finalizeGroupStageSchema = z.object({
  closed: z.boolean().default(true),
  /** Order staff decided for tied teams, by group (bracket id). */
  ties: z.array(z.object({
    bracket_id: z.number().int().positive(),
    team_ids: z.array(z.number().int().positive()).min(2).max(16),
  })).max(MAX_GROUPS).default([]),
  /** Close even though some matches have no result. */
  allowPending: z.boolean().default(false),
});
