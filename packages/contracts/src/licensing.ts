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

export const tournamentLicenseViewSchema = z.object({
  year: z.number().int(),
  freeLimit: z.number().int(),
  freeUsed: z.number().int(),
  credits: z.number().int(),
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
