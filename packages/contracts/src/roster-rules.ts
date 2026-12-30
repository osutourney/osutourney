import { z } from 'zod';

/**
 * Tiers, BWS and roster composition (`editions.settings.rosterRules`). Everything is optional:
 * an edition without tiers only limits how many players a team holds.
 */

/** Value that places a player in a tier. In `rank` and `bws` lower is better; in `rating`, higher. */
export const ROSTER_METRICS = ['rank', 'bws', 'rating'] as const;

export const limitsSchema = z.object({
  min: z.number().int().min(0).max(32).default(0),
  /** `null`: no maximum. */
  max: z.number().int().min(0).max(32).nullable().default(null),
}).refine((limits) => limits.max == null || limits.max >= limits.min, { message: 'max is below min' });

export const rosterTierSchema = z.object({
  name: z.string().trim().min(1).max(12),
  /** Lowest and highest value of the metric, both included; `null` leaves that end open. */
  from: z.number().min(0).nullable().default(null),
  to: z.number().min(0).nullable().default(null),
  perTeam: limitsSchema.default({}),
  /** Players of the tier on the field in every map. */
  perMap: limitsSchema.default({}),
});

/** Badge weighting: `rank ^ (base ^ (badges ^ exponent))`. */
export const bwsConfigSchema = z.object({
  base: z.number().gt(0).max(1).default(0.9937),
  exponent: z.number().min(0).max(5).default(2),
  /** Badges awarded before this day do not count. */
  badgesSince: z.string().date().nullable().default(null),
  /** Worse ranks keep their real rank. */
  maxRank: z.number().int().positive().nullable().default(null),
});

export const rosterRulesSchema = z.object({
  metric: z.enum(ROSTER_METRICS).default('rank'),
  tiers: z.array(rosterTierSchema).max(8).default([]),
  /** `null`: the edition does not use BWS. */
  bws: bwsConfigSchema.nullable().default(null),
  /** From this moment ranks and badges are not read from osu! again for players who have them. */
  statsFrozenAt: z.string().datetime({ offset: true }).nullable().default(null),
}).superRefine((rules, ctx) => {
  if (rules.metric === 'bws' && !rules.bws) {
    ctx.addIssue({ code: 'custom', path: ['bws'], message: 'BWS tiers need the BWS formula' });
  }
  rules.tiers.forEach((tier, index) => {
    if (tier.from != null && tier.to != null && tier.from > tier.to) {
      ctx.addIssue({ code: 'custom', path: ['tiers', index, 'to'], message: `${tier.name}: the range is reversed` });
    }
    for (const other of rules.tiers.slice(0, index)) {
      if (other.name.toLowerCase() === tier.name.toLowerCase()) {
        ctx.addIssue({ code: 'custom', path: ['tiers', index, 'name'], message: `Repeated tier: ${tier.name}` });
      } else if ((tier.from ?? 0) <= (other.to ?? Infinity) && (other.from ?? 0) <= (tier.to ?? Infinity)) {
        ctx.addIssue({ code: 'custom', path: ['tiers', index, 'from'], message: `${other.name} and ${tier.name} overlap` });
      }
    }
  });
});

export const importRatingsSchema = z.object({
  rows: z.array(z.object({
    /** osu! id or username. */
    player: z.string().trim().min(1).max(64),
    rating: z.number().min(0).max(1_000_000),
  })).min(1).max(2000),
});

/** Rule of the "tier ban": each team names maps that the rival's players of `tier` cannot play. */
export const tierBanSchema = z.object({
  tier: z.string().trim().min(1).max(12),
  perTeam: z.number().int().min(1).max(4).default(1),
});
