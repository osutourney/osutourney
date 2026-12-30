import type { LicensePackId } from '@osutourney/contracts';
import type { PriceEnv } from '../domain/licenses.js';

/** What billing asks the modules that own people. */
export type BillingDirectory = {
  isPlatformMember(userId: number): Promise<boolean>;
  isGuildStaff(userId: number, guildId: string): Promise<boolean>;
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
  /** Lobbies this installation can autoreferee at once. */
  BANCHO_MAX_CONCURRENT_LOBBIES?: number;
};

/** A webhook event still `processing` after this belongs to a process that died. */
export const WEBHOOK_CLAIM_MS = 60_000;

export type CheckoutInput = {
  user_id: number;
  tournament_id: number;
  pack: LicensePackId;
  successPath?: string;
};
