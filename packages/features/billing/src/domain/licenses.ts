import {
  FREE_BANCHO_LOBBIES, FREE_EDITIONS_PER_YEAR, LICENSED_BANCHO_LOBBIES, LICENSE_PACKS,
  type EditionLicenseTier, type LicensePackId,
} from '@osutourney/contracts';

/** What opening an edition takes: a free slot first, then a paid credit, or nothing is left. */
export function licenseToOpen(
  freeUsed: number, credits: number, freeLimit: number = FREE_EDITIONS_PER_YEAR,
): Exclude<EditionLicenseTier, 'legacy'> | null {
  if (freeUsed < freeLimit) return 'free';
  return credits > 0 ? 'full' : null;
}

/** Simultaneous autorefereed lobbies, never above what this installation runs. */
export function lobbiesFor(tier: EditionLicenseTier | undefined, installationCap: number, extra = 0): number {
  return Math.min((tier === 'full' ? LICENSED_BANCHO_LOBBIES : FREE_BANCHO_LOBBIES) + extra, installationCap);
}

export const licenseYear = (date: Date) => date.getUTCFullYear();

/** Paddle catalog price ids of the edition packs. */
export type PriceEnv = {
  BILLING_PRICE_EDITION_1?: string;
  BILLING_PRICE_EDITION_3?: string;
  BILLING_PRICE_EDITION_10?: string;
};

const PRICE_KEYS: Record<LicensePackId, keyof PriceEnv> = {
  one: 'BILLING_PRICE_EDITION_1',
  three: 'BILLING_PRICE_EDITION_3',
  ten: 'BILLING_PRICE_EDITION_10',
};

export const priceIdOfPack = (pack: LicensePackId, env: PriceEnv) => env[PRICE_KEYS[pack]]?.trim() ?? '';

export function packOfPriceId(priceId: string | undefined, env: PriceEnv) {
  if (!priceId) return undefined;
  return LICENSE_PACKS.find((pack) => priceIdOfPack(pack.id, env) === priceId);
}

/** First line of a Paddle transaction: the price and how many units of it were paid. */
export function firstPaddleItem(data: Record<string, unknown>): { priceId?: string; quantity: number } {
  const [first] = Array.isArray(data.items) ? data.items as Array<Record<string, unknown>> : [];
  const price = first?.price as Record<string, unknown> | undefined;
  const priceId = first?.price_id ?? price?.id;
  const quantity = Number(first?.quantity ?? 1);
  return {
    priceId: typeof priceId === 'string' ? priceId : undefined,
    quantity: Number.isInteger(quantity) && quantity > 0 ? quantity : 1,
  };
}
