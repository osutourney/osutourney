import { z } from 'zod';

/** One required/optional group of allowed mod-sets for FM composition. */
export const fmRuleGroupSchema = z.object({
  /** Each inner array is an allowed mod combination (sorted/compared as set). Empty = NM. */
  anyOf: z.array(z.array(z.string())).min(1),
  /** Minimum players that must match one of `anyOf`. */
  count: z.number().int().min(0).default(1),
  /** Optional upper bound (defaults to count). */
  max: z.number().int().min(0).optional(),
});

export const fmRulesSchema = z.object({
  requiredGroups: z.array(fmRuleGroupSchema).default([]),
  scope: z.enum(['lobby', 'per_team']).default('per_team'),
  /** Mods that the players have to add up to. A player with mods counts 1, whatever the mods. */
  minMods: z.number().int().min(0).max(32).optional(),
  /** Combinations that count something else: `{ "HDHR": 2 }`. */
  modWeights: z.record(z.number().min(0).max(8)).optional(),
});
export type FmRules = z.infer<typeof fmRulesSchema>;
export type FmRuleGroup = z.infer<typeof fmRuleGroupSchema>;
