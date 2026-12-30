import type { BillingNotifier } from '@osutourney/billing';
import { parseUserId } from '@osutourney/contracts/ids';
import type { NotifyService } from '@osutourney/notify';

/** Billing's notices, sent as a Discord direct message to whoever donated. */
export function billingNotifier(notify: Pick<NotifyService, 'enqueue'>): BillingNotifier {
  return async ({ user_id, discord_id, template, guild_id, expiresAt, graceUntil }) => {
    if (!discord_id) return;
    await notify.enqueue({
      channel: `dm:${discord_id}`,
      user_id: parseUserId(user_id) ?? undefined,
      template,
      payload: {},
      vars: { guild_id, expiresAt, graceUntil },
    });
  };
}
