export const PlanFree = 'free';
/** Legacy paid label kept in DB rows; treated as donor access. */
export const PlanPro = 'pro';
/** Canonical paid donation plan code exposed by APIs. */
export const PlanDonor = 'donor';

export const StatusActive = 'active';
export const StatusGrace = 'grace';
export const StatusExpired = 'expired';

export const SourceGuildPurchase = 'guild_purchase';
export const SourceGuildSub = 'guild_sub';
export const SourceDonation = 'donation';

/** Grace after prepaid ends_at before falling to Free. Donor still grants features in grace. */
export const GRACE_DAYS_AFTER_EXPIRY = 3;

/** Free Autoreferee: one simultaneous IRC lobby per sticky account. */
export const FREE_BANCHO_CONCURRENT_LOBBIES = 1;

export const DONATION_USD = 5;
export const DONATION_MONTHS = 1;
const DAYS_PER_PAID_MONTH = 30;
export const DONATION_CENTS = DONATION_USD * 100;

export const PRO_MONTHS_MIN = 1;
export const PRO_MONTHS_MAX = 12;
export const PRO_MONTHLY_USD = 10;
export const PRO_FULL_PRICE_SERVERS = 2;
export const PRO_EXTRA_SERVER_FACTOR = 0.9;
export const PRO_DURATION_DISCOUNT_FROM = 3;

/** Duration-discount anchors (USD). Months 1–2 use monthly×months. */
export const PRO_DURATION_USD: Record<number, number> = {
  1: 10,
  3: 25,
  6: 45,
  12: 80,
};

const PRO_PRICE_ANCHORS = [3, 6, 12] as const;

/** Shorthand interval: 1 prepaid month. */
export const IntervalMonth = 'month';
/** Shorthand interval: 12 prepaid months. */
export const IntervalYear = 'year';
export type BillingInterval = typeof IntervalMonth | typeof IntervalYear;

/** Canonical plans are `free` | `donor`. Legacy `pro` / unlimited / advanced → donor. */
export function normalizeGuildPlan(plan: string): string {
  if (
    plan === PlanDonor
    || plan === PlanPro
    || plan === 'unlimited'
    || plan === 'advanced'
  ) {
    return PlanDonor;
  }
  return PlanFree;
}

export function isPaidGuildPlan(plan: string): boolean {
  return normalizeGuildPlan(plan) === PlanDonor;
}

export function planRank(plan: string): number {
  return normalizeGuildPlan(plan) === PlanDonor ? 1 : 0;
}

export function normalizePurchaseMonths(months: number): number {
  if (!Number.isFinite(months) || months < PRO_MONTHS_MIN) return PRO_MONTHS_MIN;
  if (months > PRO_MONTHS_MAX) return PRO_MONTHS_MAX;
  return Math.trunc(months);
}

export function isCatalogPurchaseMonths(months: number): boolean {
  return Object.prototype.hasOwnProperty.call(PRO_DURATION_USD, normalizePurchaseMonths(months));
}

function roundMoneyUSD(value: number): number {
  return Math.round(value * 100) / 100;
}

export function proPriceUSD(months: number): number {
  const m = normalizePurchaseMonths(months);
  if (m < PRO_DURATION_DISCOUNT_FROM) return roundMoneyUSD(PRO_MONTHLY_USD * m);
  if (PRO_DURATION_USD[m] != null) return PRO_DURATION_USD[m]!;
  let lo: number = PRO_PRICE_ANCHORS[0];
  let hi: number = PRO_PRICE_ANCHORS[PRO_PRICE_ANCHORS.length - 1]!;
  for (let i = 0; i < PRO_PRICE_ANCHORS.length - 1; i++) {
    if (m >= PRO_PRICE_ANCHORS[i]! && m <= PRO_PRICE_ANCHORS[i + 1]!) {
      lo = PRO_PRICE_ANCHORS[i]!;
      hi = PRO_PRICE_ANCHORS[i + 1]!;
      break;
    }
  }
  const t = (m - lo) / (hi - lo);
  return roundMoneyUSD(PRO_DURATION_USD[lo]! + t * (PRO_DURATION_USD[hi]! - PRO_DURATION_USD[lo]!));
}

/** First 2 servers full unit; from the 3rd each is 10% off. */
export function proPriceUSDForGuilds(months: number, guildCount: number): number {
  const qty = Math.max(1, guildCount);
  const unit = proPriceUSD(months);
  if (qty <= PRO_FULL_PRICE_SERVERS) return roundMoneyUSD(unit * qty);
  const full = unit * PRO_FULL_PRICE_SERVERS;
  const extra = unit * PRO_EXTRA_SERVER_FACTOR * (qty - PRO_FULL_PRICE_SERVERS);
  return roundMoneyUSD(full + extra);
}

export function proPriceCentsForGuilds(months: number, guildCount: number): number {
  return Math.round(proPriceUSDForGuilds(months, guildCount) * 100);
}

export function needsCustomCheckoutAmount(months: number, guildCount: number): boolean {
  const qty = Math.max(1, guildCount);
  if (!isCatalogPurchaseMonths(months)) return true;
  return qty > PRO_FULL_PRICE_SERVERS;
}

export function addMonths(from: Date, months: number): Date {
  const next = new Date(from);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

export function addDays(from: Date, days: number): Date {
  const next = new Date(from);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

/** End of a paid period: whole months, but never less than the 30 days per month that are promised. */
export function addPaidMonths(from: Date, months: number): Date {
  const calendar = addMonths(from, months);
  const promised = addDays(from, DAYS_PER_PAID_MONTH * months);
  return calendar > promised ? calendar : promised;
}

/** Add one prepaid period from an interval shorthand. */
export function addBillingPeriod(from: Date, interval: BillingInterval): Date {
  return addPaidMonths(from, interval === IntervalYear ? 12 : 1);
}

/** Paddle catalog price ids for donation / legacy prepaid months. */
export type PriceEnv = {
  BILLING_PRICE_DONATION?: string;
  BILLING_PRICE_GUILD_PRO?: string;
  BILLING_PRICE_GUILD_PRO_3M?: string;
  BILLING_PRICE_GUILD_PRO_6M?: string;
  BILLING_PRICE_GUILD_PRO_12M?: string;
};

/** Prefer dedicated donation price; fall back to 1-month guild Pro catalog id. */
export function donationPriceId(env: PriceEnv): string {
  return (env.BILLING_PRICE_DONATION || env.BILLING_PRICE_GUILD_PRO || '').trim();
}

export function priceIdForMonths(months: number, env: PriceEnv): string {
  const m = normalizePurchaseMonths(months);
  if (m === 1) {
    const donation = donationPriceId(env);
    if (donation) return donation;
  }
  if (m === 3 && env.BILLING_PRICE_GUILD_PRO_3M) return env.BILLING_PRICE_GUILD_PRO_3M;
  if (m === 6 && env.BILLING_PRICE_GUILD_PRO_6M) return env.BILLING_PRICE_GUILD_PRO_6M;
  if (m === 12 && env.BILLING_PRICE_GUILD_PRO_12M) return env.BILLING_PRICE_GUILD_PRO_12M;
  if (m === 1 && env.BILLING_PRICE_GUILD_PRO) return env.BILLING_PRICE_GUILD_PRO;
  return env.BILLING_PRICE_GUILD_PRO || '';
}

export function planFromPriceId(
  priceId: string | undefined | null,
  env: PriceEnv,
): { plan: string; months: number } | undefined {
  const id = priceId?.trim();
  if (!id) return undefined;
  const donation = donationPriceId(env);
  if (donation && donation === id) return { plan: PlanDonor, months: DONATION_MONTHS };
  const entries: Array<{ months: number; priceId: string }> = [
    { months: 12, priceId: env.BILLING_PRICE_GUILD_PRO_12M ?? '' },
    { months: 6, priceId: env.BILLING_PRICE_GUILD_PRO_6M ?? '' },
    { months: 3, priceId: env.BILLING_PRICE_GUILD_PRO_3M ?? '' },
    { months: 1, priceId: env.BILLING_PRICE_GUILD_PRO ?? '' },
  ];
  const hit = entries.find((entry) => entry.priceId && entry.priceId === id);
  return hit ? { plan: PlanDonor, months: hit.months } : undefined;
}

export function extractPriceIdFromPaddleData(data: Record<string, unknown>): string | undefined {
  const items = data.items;
  if (Array.isArray(items) && items.length > 0) {
    const first = items[0] as Record<string, unknown>;
    const price = first.price as Record<string, unknown> | undefined;
    const fromItem = first.price_id ?? price?.id;
    if (typeof fromItem === 'string' && fromItem) return fromItem;
  }
  const details = data.details as Record<string, unknown> | undefined;
  const lineItems = details?.line_items;
  if (Array.isArray(lineItems) && lineItems.length > 0) {
    const first = lineItems[0] as Record<string, unknown>;
    const price = first.price as Record<string, unknown> | undefined;
    const fromLine = first.price_id ?? price?.id;
    if (typeof fromLine === 'string' && fromLine) return fromLine;
  }
  if (typeof data.price_id === 'string' && data.price_id) return data.price_id;
  return undefined;
}

export function extractGuildIdFromPaddleData(data: Record<string, unknown>): string {
  const custom = data.custom_data as Record<string, unknown> | undefined;
  const nested = data.transaction as Record<string, unknown> | undefined;
  const nestedCustom = nested?.custom_data as Record<string, unknown> | undefined;
  const subscription = data.subscription as Record<string, unknown> | undefined;
  const subCustom = subscription?.custom_data as Record<string, unknown> | undefined;
  const value = data.guild_id
    ?? custom?.guild_id
    ?? nestedCustom?.guild_id
    ?? subCustom?.guild_id;
  return typeof value === 'string' ? value : String(value ?? '');
}

export function extractGuildIdsFromPaddleData(data: Record<string, unknown>): string[] {
  const custom = data.custom_data as Record<string, unknown> | undefined;
  const raw = custom?.guild_ids ?? data.guild_ids;
  if (Array.isArray(raw)) {
    return raw.map((value) => String(value)).filter(Boolean);
  }
  const single = extractGuildIdFromPaddleData(data);
  return single ? [single] : [];
}

export function extractMonthsFromPaddleData(data: Record<string, unknown>): number | undefined {
  const custom = data.custom_data as Record<string, unknown> | undefined;
  const value = custom?.months ?? data.months;
  if (typeof value === 'number' && Number.isFinite(value)) return normalizePurchaseMonths(value);
  if (typeof value === 'string' && value.trim()) return normalizePurchaseMonths(Number(value));
  return undefined;
}

export function isEntitlementActive(
  row: { plan?: string | null; status?: string | null; expiresAt?: Date | null; graceUntil?: Date | null } | null | undefined,
  now = new Date(),
): boolean {
  if (!row || !isPaidGuildPlan(String(row.plan ?? PlanFree))) return false;
  if (row.status === StatusActive) {
    if (!row.expiresAt) return true;
    return row.expiresAt > now;
  }
  if (row.status === StatusGrace) {
    if (row.graceUntil && row.graceUntil > now) return true;
    if (row.expiresAt && row.expiresAt > now) return true;
  }
  return false;
}
