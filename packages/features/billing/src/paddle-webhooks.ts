import { createHmac, timingSafeEqual } from 'node:crypto';
import { parseEntityId, parseUserId } from '@osutourney/contracts/ids';
import { and, eq, lt } from 'drizzle-orm';
import { billingActions, entitlements, type DbPair } from '@osutourney/database';
import {
  DONATION_MONTHS,
  extractGuildIdsFromPaddleData,
  extractMonthsFromPaddleData,
  extractPriceIdFromPaddleData,
  planFromPriceId,
} from './plans.js';
import { DomainError } from '@osutourney/domain-kit';
import { type BillingEnv, WEBHOOK_CLAIM_MS } from './billing-types.js';
import type { GuildEntitlements, Writer } from './guild-entitlements.js';

/** Signed Paddle events: claimed once, then applied to the donation and the entitlement. */
export class PaddleWebhooks {
  constructor(
    private readonly db: DbPair,
    private readonly env: BillingEnv,
    private readonly entitlements: GuildEntitlements,
  ) {}

  /**
   * Activate / extend donor entitlements on completed Paddle transactions.
   */
  async handlePaddleWebhook(payload: unknown, signature?: string, rawBody?: string) {
    const body = rawBody ?? JSON.stringify(payload);
    const { PADDLE_WEBHOOK_SECRET: secret, allowUnsignedWebhooks } = this.env;
    if (secret ? !signature || !this.verifySignature(body, signature) : !allowUnsignedWebhooks) {
      throw DomainError.unauthorized('Invalid Paddle signature');
    }

    const value = payload as {
      event_id?: number | string;
      event_type?: string;
      data?: Record<string, unknown>;
    };
    const data = (value.data ?? {}) as Record<string, unknown>;
    const custom = (data.custom_data ?? {}) as Record<string, unknown>;
    const user_id = typeof custom.user_id === 'number'
      ? custom.user_id
      : typeof custom.user_id === 'string'
        ? parseUserId(custom.user_id) ?? undefined
        : undefined;
    const eventType = String(value.event_type ?? 'webhook').toLowerCase();
    const isCompleted =
      eventType.includes('transaction.completed')
      || eventType.includes('payment.succeeded')
      || eventType === 'payment.succeeded';

    const event = await this.claimWebhookEvent(value.event_id, value.event_type, payload, user_id);
    if (!event) return { duplicate: true as const };
    try {
      // All or nothing: a retry must not find one server extended and the rest not.
      return await this.db.dbWrite.transaction(async (tx) => {
        let entitlementId: number | undefined;
        let status = 'logged';
        if (isCompleted) {
          const billingActionId = parseEntityId(custom.billing_action_id as string | number | undefined);
          const { guildIds, months } = await this.donationOf(data, billingActionId);
          for (const guildId of guildIds) {
            entitlementId = (await this.entitlements.forceExtend(guildId, months, user_id, tx)).entitlement.id;
            status = 'completed';
          }
          if (billingActionId != null && status === 'completed') {
            await this.markDonationPaid(tx, billingActionId, entitlementId, value.event_type);
          }
        }
        const processed = { status, entitlement_id: entitlementId, processedAt: new Date(), updatedAt: new Date() };
        const claimed = await tx.update(billingActions).set(processed)
          .where(and(eq(billingActions.id, event.id), eq(billingActions.status, 'processing')))
          .returning();
        // Another delivery took over a slow claim and finished first: undo what this one granted.
        if (!claimed.length) throw DomainError.conflict('Paddle event already processed');
        return { ...event, ...processed };
      });
    } catch (error) {
      // Paddle sends it again: it has to find the event free.
      await this.db.dbWrite.delete(billingActions)
        .where(and(eq(billingActions.id, event.id), eq(billingActions.status, 'processing')));
      throw error;
    }
  }

  /**
   * Paddle delivers an event more than once and each payment only counts one time. The row is
   * taken before granting anything; one left half done by a process that died is taken over.
   */
  private async claimWebhookEvent(
    eventId: string | number | undefined,
    type: string | undefined,
    payload: unknown,
    user_id: number | undefined,
  ) {
    const providerActionId = eventId == null ? undefined : String(eventId);
    const [created] = await this.db.dbWrite
      .insert(billingActions)
      .values({
        provider: 'paddle',
        providerActionId,
        type: type ?? 'webhook',
        status: 'processing',
        payload: payload as Record<string, unknown>,
        user_id,
      })
      .onConflictDoNothing()
      .returning();
    if (created || providerActionId === undefined) return created ?? null;
    const now = new Date();
    const [stale] = await this.db.dbWrite
      .update(billingActions)
      .set({ updatedAt: now })
      .where(and(
        eq(billingActions.provider, 'paddle'),
        eq(billingActions.providerActionId, providerActionId),
        eq(billingActions.status, 'processing'),
        lt(billingActions.updatedAt, new Date(now.getTime() - WEBHOOK_CLAIM_MS)),
      ))
      .returning();
    if (stale) return stale;
    const [current] = await this.db.dbWrite.select({ status: billingActions.status }).from(billingActions)
      .where(and(eq(billingActions.provider, 'paddle'), eq(billingActions.providerActionId, providerActionId)))
      .limit(1);
    // Still being applied, maybe by a process that died: a 2xx would stop Paddle from retrying.
    if (current?.status === 'processing') throw DomainError.conflict('Paddle event is still being processed');
    return null;
  }

  /**
   * What a payment buys. Our own checkout record decides; `custom_data` can be written by whoever
   * opens a checkout in the browser, so without that record the price decides, for one server.
   */
  private async donationOf(data: Record<string, unknown>, billingActionId: number | null) {
    const action = billingActionId == null ? null : await this.entitlements.getByActionId(billingActionId);
    if (action?.providerActionId && action.providerActionId === String(data.id ?? '')) {
      const checkout = { custom_data: action.payload };
      return {
        guildIds: extractGuildIdsFromPaddleData(checkout),
        months: extractMonthsFromPaddleData(checkout) ?? DONATION_MONTHS,
      };
    }
    return {
      guildIds: extractGuildIdsFromPaddleData(data).slice(0, 1),
      months: planFromPriceId(extractPriceIdFromPaddleData(data), this.env)?.months ?? DONATION_MONTHS,
    };
  }

  private async markDonationPaid(tx: Writer, id: number, entitlement_id: number | undefined, webhookEvent: string | undefined) {
    const payload = (await this.entitlements.getByActionId(id, tx))?.payload as Record<string, unknown> | undefined;
    await tx
      .update(billingActions)
      .set({
        status: 'completed',
        entitlement_id,
        processedAt: new Date(),
        updatedAt: new Date(),
        payload: { ...payload, webhookEvent, paymentStatus: 'paid' },
      })
      .where(eq(billingActions.id, id));
  }

  private verifySignature(body: string, signature: string) {
    const parts = Object.fromEntries(signature.split(';').map((part) => part.split('=', 2)));
    const signedBody = parts.ts ? `${parts.ts}:${body}` : body;
    const expected = createHmac('sha256', this.env.PADDLE_WEBHOOK_SECRET)
      .update(signedBody)
      .digest('hex');
    const provided = parts.h1 ?? signature.replace(/^sha256=/, '');
    const given = Buffer.from(provided);
    const wanted = Buffer.from(expected);
    return given.length === wanted.length && timingSafeEqual(given, wanted);
  }
}
