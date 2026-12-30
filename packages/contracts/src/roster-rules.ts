import { z } from 'zod';
import { asRecord } from './json.js';
import { rosterCap } from './roster-draft.js';
import { readEditionSettings } from './stored-edition-settings.js';

/**
 * Tiers, BWS and roster composition (`editions.settings.rosterRules`). Everything is optional:
 * an edition without tiers only limits how many players a team holds.
 */

/** Value that places a player in a tier. In `rank` and `bws` lower is better; in `rating`, higher. */
export const ROSTER_METRICS = ['rank', 'bws', 'rating'] as const;
export type RosterMetric = (typeof ROSTER_METRICS)[number];

const limitsSchema = z.object({
  min: z.number().int().min(0).max(32).default(0),
  /** `null`: no maximum. */
  max: z.number().int().min(0).max(32).nullable().default(null),
}).refine((limits) => limits.max == null || limits.max >= limits.min, { message: 'max is below min' });
export type RosterLimits = z.infer<typeof limitsSchema>;

export const rosterTierSchema = z.object({
  name: z.string().trim().min(1).max(12),
  /** Lowest and highest value of the metric, both included; `null` leaves that end open. */
  from: z.number().min(0).nullable().default(null),
  to: z.number().min(0).nullable().default(null),
  perTeam: limitsSchema.default({}),
  /** Players of the tier on the field in every map. */
  perMap: limitsSchema.default({}),
});
export type RosterTier = z.infer<typeof rosterTierSchema>;

/** Badge weighting: `rank ^ (base ^ (badges ^ exponent))`. */
export const bwsConfigSchema = z.object({
  base: z.number().gt(0).max(1).default(0.9937),
  exponent: z.number().min(0).max(5).default(2),
  /** Badges awarded before this day do not count. */
  badgesSince: z.string().date().nullable().default(null),
  /** Worse ranks keep their real rank. */
  maxRank: z.number().int().positive().nullable().default(null),
});
export type BwsConfig = z.infer<typeof bwsConfigSchema>;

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
export type RosterRules = z.infer<typeof rosterRulesSchema>;

/** Rules stored in the edition settings, or `null` when it has none (or they are not valid). */
export function readRosterRules(editionSettings: unknown): RosterRules | null {
  const raw = readEditionSettings(editionSettings).rosterRules;
  if (raw == null) return null;
  const parsed = rosterRulesSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Badges awarded on or after `since` (a day). Without it, all of them. */
export function countBadges(awardedAt: readonly string[], since: string | null): number {
  if (!since) return awardedAt.length;
  const from = Date.parse(since);
  return awardedAt.filter((date) => Date.parse(date) >= from).length;
}

export function bwsRank(rank: number, badges: number, config: BwsConfig): number {
  if (badges <= 0 || rank <= 1 || (config.maxRank != null && rank > config.maxRank)) return rank;
  return Math.max(1, Math.round(rank ** (config.base ** (badges ** config.exponent))));
}

export type PlayerStats = { rank?: number | null; bws?: number | null; rating?: number | null };

export function playerMetric(rules: Pick<RosterRules, 'metric'>, player: PlayerStats): number | null {
  return player[rules.metric] ?? null;
}

/** Tier whose range holds the player's value; `null` without a value or outside every range. */
export function tierOf(rules: RosterRules, player: PlayerStats): string | null {
  const value = playerMetric(rules, player);
  if (value == null) return null;
  return rules.tiers.find((tier) => value >= (tier.from ?? 0) && value <= (tier.to ?? Infinity))?.name ?? null;
}

/** Rank that the edition's rank limits look at: BWS when it uses it. */
export function eligibilityRank(rules: RosterRules | null, player: PlayerStats): number | null {
  return (rules?.bws ? player.bws : null) ?? player.rank ?? null;
}

/** Dates of the badges stored in `players.profile.badges`; `null` when osu! was never asked. */
export function readBadgeDates(profile: unknown): string[] | null {
  const badges = asRecord(profile).badges;
  return Array.isArray(badges) ? badges.filter((date): date is string => typeof date === 'string') : null;
}

/**
 * BWS and tier of a player from what is stored. A tier set by staff (`profile.tierManual`)
 * stays while the edition has that tier.
 */
export function derivePlayerStats(
  rules: RosterRules | null,
  player: { rank: number | null; rating: number | null; tier: string | null; profile: unknown },
): { bws: number | null; tier: string | null } {
  if (!rules) return { bws: null, tier: null };
  const badges = readBadgeDates(player.profile);
  const bws = rules.bws && player.rank != null && badges
    ? bwsRank(player.rank, countBadges(badges, rules.bws.badgesSince), rules.bws)
    : null;
  const manual = asRecord(player.profile).tierManual === true && rules.tiers.some((tier) => tier.name === player.tier);
  return { bws, tier: manual ? player.tier : tierOf(rules, { rank: player.rank, rating: player.rating, bws }) };
}

/** Fewest players a team needs to compete: the minimum roster, never below the team on the field. */
export function rosterMin(edition: { teamSize: number; teamRoster: number; teamRosterMin?: number | null }): number {
  return Math.min(rosterCap(edition), Math.max(1, edition.teamSize, edition.teamRosterMin ?? 0));
}

export type TierCount = { name: string; count: number; min: number; max: number | null; missing: number; full: boolean };

/** How a team fills each tier. `tiers` holds the tier of each member. */
export function teamComposition(rules: RosterRules | null, tiers: ReadonlyArray<string | null | undefined>): TierCount[] {
  return (rules?.tiers ?? []).map(({ name, perTeam }) => {
    const count = tiers.filter((tier) => tier === name).length;
    return {
      name,
      count,
      min: perTeam.min,
      max: perTeam.max,
      missing: Math.max(0, perTeam.min - count),
      full: perTeam.max != null && count >= perTeam.max,
    };
  });
}

export type RosterBlock = { code: 'TEAM_FULL' | 'TIER_FULL'; message: string };

/**
 * Why a team cannot take one more player, or `null` when it can. A player without a tier yet
 * is let in: screening is where that gets settled.
 */
export function rosterBlock(
  edition: { teamSize: number; teamRoster: number; settings?: unknown },
  memberTiers: ReadonlyArray<string | null>,
  tier: string | null | undefined,
): RosterBlock | null {
  const cap = rosterCap(edition);
  if (memberTiers.length >= cap) return { code: 'TEAM_FULL', message: `Team is full (${cap} players)` };
  const slot = teamComposition(readRosterRules(edition.settings), memberTiers).find((entry) => entry.name === tier);
  return slot?.full ? { code: 'TIER_FULL', message: `The team already has ${slot.max}×${slot.name}` } : null;
}

/** "1×T2, 2×T3": what the team still needs; empty when it is complete. */
export function missingTiersLabel(composition: readonly TierCount[]): string {
  return composition.filter((tier) => tier.missing > 0).map((tier) => `${tier.missing}×${tier.name}`).join(', ');
}

/** "1×T1, 2×T2, ≥1×T3": the limits of each tier; empty when none has any. */
export function tierLimitsLabel(rules: RosterRules | null, scope: 'perTeam' | 'perMap'): string {
  return (rules?.tiers ?? []).flatMap(({ name, [scope]: { min, max } }) => {
    if (max == null) return min > 0 ? [`≥${min}×${name}`] : [];
    if (min === max) return [`${min}×${name}`];
    return [min > 0 ? `${min}–${max}×${name}` : `≤${max}×${name}`];
  }).join(', ');
}

/** Whether the tiers can fill a roster of `cap` and a map of `teamSize` players. */
export function rosterRulesProblems(
  rules: RosterRules,
  edition: { teamSize: number; teamRoster: number },
): Array<'perTeamTooMany' | 'perTeamTooFew' | 'perMapTooMany' | 'perMapTooFew'> {
  if (rules.tiers.length === 0) return [];
  const cap = rosterCap(edition);
  const min = (pick: (tier: RosterTier) => RosterLimits) => rules.tiers.reduce((sum, tier) => sum + pick(tier).min, 0);
  const max = (pick: (tier: RosterTier) => RosterLimits) =>
    rules.tiers.reduce((sum, tier) => sum + (pick(tier).max ?? Infinity), 0);
  return [
    ...(min((tier) => tier.perTeam) > cap ? ['perTeamTooMany' as const] : []),
    ...(max((tier) => tier.perTeam) < edition.teamSize ? ['perTeamTooFew' as const] : []),
    ...(min((tier) => tier.perMap) > edition.teamSize ? ['perMapTooMany' as const] : []),
    ...(max((tier) => tier.perMap) < edition.teamSize ? ['perMapTooFew' as const] : []),
  ];
}

export type RatingRow = { player: string; rating: number };

/**
 * Reads pasted ratings: one player per line, `osu! id or name, rating` (comma, semicolon or tab).
 * A first line without a number is taken as the header.
 */
export function parseRatingsCsv(text: string): { rows: RatingRow[]; invalid: string[] } {
  const rows: RatingRow[] = [];
  const invalid: string[] = [];
  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const cells = line.split(/[\t;,]/).map((cell) => cell.trim().replace(/^"(.*)"$/, '$1'));
    const player = cells[0] ?? '';
    const rating = cells[1] ? Number(cells[1]) : Number.NaN;
    if (player && cells.length === 2 && Number.isFinite(rating) && rating >= 0) rows.push({ player, rating });
    else if (index > 0 || /\d/.test(cells[1] ?? '')) invalid.push(line.trim());
  });
  return { rows, invalid };
}

export const importRatingsSchema = z.object({
  rows: z.array(z.object({
    /** osu! id or username. */
    player: z.string().trim().min(1).max(64),
    rating: z.number().min(0).max(1_000_000),
  })).min(1).max(2000),
});
export type ImportRatingsDto = z.infer<typeof importRatingsSchema>;

/** Rule of the "tier ban": each team names maps that the rival's players of `tier` cannot play. */
export const tierBanSchema = z.object({
  tier: z.string().trim().min(1).max(12),
  perTeam: z.number().int().min(1).max(4).default(1),
});
export type TierBan = z.infer<typeof tierBanSchema>;
