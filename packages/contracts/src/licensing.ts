import { z } from 'zod';
import { idSchema } from './ids.js';

/**
 * Licenses belong to a tournament. Every tournament opens a couple of editions a year for free with
 * the whole automation; a paid edition credit adds room and looks, never a missing basic.
 */
export const FREE_EDITIONS_PER_YEAR = 2;
/** Simultaneous autorefereed lobbies of a free and of a licensed edition. */
export const FREE_BANCHO_LOBBIES = 2;
export const LICENSED_BANCHO_LOBBIES = 4;

export const licensePackIdSchema = z.enum(['one', 'three', 'ten']);
export type LicensePackId = z.infer<typeof licensePackIdSchema>;

/** One-time USD prices. Credits do not expire. */
export const LICENSE_PACKS: ReadonlyArray<{ id: LicensePackId; editions: number; cents: number }> = [
  { id: 'one', editions: 1, cents: 600 },
  { id: 'three', editions: 3, cents: 1500 },
  { id: 'ten', editions: 10, cents: 4000 },
];

export const licensePack = (id: LicensePackId) => LICENSE_PACKS.find((pack) => pack.id === id)!;

export const editionLicenseTierSchema = z.enum(['free', 'full', 'legacy']);
export type EditionLicenseTier = z.infer<typeof editionLicenseTierSchema>;

export const licenseCheckoutSchema = z.object({
  pack: licensePackIdSchema,
  /** Where the payment form sends the buyer back to. */
  successPath: z.string().max(512).startsWith('/').optional(),
});

export const licenseGrantSchema = z.object({
  tournament_id: idSchema,
  editions: z.number().int().min(1).max(100),
});

/**
 * Perks funded by donations to the whole platform. Operators define them and switch them on;
 * every kind but `custom` changes what billing does, `custom` is only shown.
 */
export const PERK_KINDS = [
  'free_editions', 'extra_lobbies', 'pack_discount', 'bonus_credits', 'premium_features', 'custom',
] as const;
export const perkKindSchema = z.enum(PERK_KINDS);
export type PerkKind = z.infer<typeof perkKindSchema>;

export const perkAudienceSchema = z.enum(['everyone', 'supporters']);
export type PerkAudience = z.infer<typeof perkAudienceSchema>;

/** Kinds whose `amount` says how much. */
export const PERK_KINDS_WITH_AMOUNT: ReadonlyArray<PerkKind> = [
  'free_editions', 'extra_lobbies', 'pack_discount', 'bonus_credits',
];

const perkFields = z.object({
  kind: perkKindSchema,
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(400).default(''),
  amount: z.number().int().min(0).max(100).default(0),
  /** `pack_discount` only: the Paddle discount applied at checkout. */
  reference: z.string().trim().max(128).default(''),
  audience: perkAudienceSchema.default('supporters'),
  active: z.boolean().default(false),
});

export const perkInputSchema = perkFields.superRefine((perk, ctx) => {
  if (PERK_KINDS_WITH_AMOUNT.includes(perk.kind) && perk.amount < 1) {
    ctx.addIssue({ code: 'custom', path: ['amount'], message: 'This perk needs an amount' });
  }
  if (perk.kind === 'pack_discount' && !perk.reference) {
    ctx.addIssue({ code: 'custom', path: ['reference'], message: 'A discount needs its Paddle discount id' });
  }
});
export type PerkInput = z.infer<typeof perkInputSchema>;

export const perkToggleSchema = z.object({ active: z.boolean() });

export const supporterInputSchema = z.object({
  tournament_id: idSchema,
  note: z.string().trim().max(200).default(''),
});

export const opsPerksViewSchema = z.object({
  perks: z.array(perkFields.extend({ id: z.number().int() })),
  supporters: z.array(z.object({
    tournament_id: z.number().int(),
    name: z.string(),
    note: z.string(),
  })),
});
export type OpsPerksView = z.infer<typeof opsPerksViewSchema>;
export type PerkView = OpsPerksView['perks'][number];

export const tournamentLicenseViewSchema = z.object({
  year: z.number().int(),
  freeLimit: z.number().int(),
  freeUsed: z.number().int(),
  credits: z.number().int(),
  /** Donation perks this tournament has right now. */
  perks: z.array(z.object({ name: z.string(), description: z.string() })),
  discountPercent: z.number().int(),
  editions: z.array(z.object({
    edition_id: z.number().int(),
    tier: editionLicenseTierSchema,
    year: z.number().int(),
    activatedAt: z.string(),
  })),
  purchases: z.array(z.object({
    id: z.number().int(),
    status: z.string(),
    editions: z.number().int().nullable(),
    amountCents: z.number().int().nullable(),
    createdAt: z.string().nullable(),
  })),
});
export type TournamentLicenseView = z.infer<typeof tournamentLicenseViewSchema>;
