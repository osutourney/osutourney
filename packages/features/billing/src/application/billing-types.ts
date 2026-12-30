import { parseUserId } from '@osutourney/contracts/ids';
import { type BillingInterval, type PriceEnv } from '../domain/plans.js';
import { DomainError } from '@osutourney/domain-kit';

/** What billing asks the modules that own people. */
export type BillingDirectory = {
  isPlatformMember(userId: number): Promise<boolean>;
  isGuildStaff(userId: number, guildId: string): Promise<boolean>;
  discordIdOf(userId: number): Promise<string | null>;
};

export type BillingEnv = PriceEnv & {
  PADDLE_API_KEY: string;
  PADDLE_WEBHOOK_SECRET: string;
  /** Public client-side token: the web opens the payment form with it. */
  PADDLE_CLIENT_TOKEN: string;
  /** Local development only: accept webhooks while `PADDLE_WEBHOOK_SECRET` is empty. */
  allowUnsignedWebhooks?: boolean;
  PADDLE_API_URL?: string;
  FRONTEND_URL?: string;
  /** Donor Bancho concurrency; falls back to process env / 4. */
  BANCHO_MAX_CONCURRENT_LOBBIES?: number;
};

/** A webhook event still `processing` after this belongs to a process that died. */
export const WEBHOOK_CLAIM_MS = 60_000;

export function requireUserId(ref: string | number | null | undefined): number {
  const id = parseUserId(ref);
  if (id == null) throw DomainError.invalid('user_id is required');
  return id;
}

export type BillingNotifier = (input: {
  user_id: string;
  discord_id: string | null;
  template: 'billing_renew_reminder' | 'billing_grace' | 'billing_expired';
  guild_id: string;
  expiresAt?: string | null;
  graceUntil?: string | null;
}) => Promise<void>;

export type SubscribeInput = {
  user_id: number;
  /** Primary guild (legacy single-guild clients). */
  guild_id?: string;
  /** All servers receiving donor access in one checkout. */
  guild_ids?: string[];
  /** Prepaid months 1–12 (donations default to 1). */
  months?: number;
  planCode?: string;
  /** Optional shorthand: `month` → 1, `year` → 12 (when `months` omitted). */
  billingInterval?: BillingInterval;
  clientActionKey?: string;
  successPath?: string;
  cancelPath?: string;
};
