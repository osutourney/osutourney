import { createHmac, timingSafeEqual } from 'node:crypto';
import { parseEntityId, parseUserId } from '@osutourney/contracts/ids';
import { DomainError } from '@osutourney/domain-kit';
import { firstPaddleItem, packOfPriceId } from '../domain/licenses.js';
import { type BillingEnv, WEBHOOK_CLAIM_MS } from './billing-types.js';
import type { PaymentTx, WebhookStore } from '../stores.js';

/** Signed Paddle events: claimed once, then turned into edition credits. */
export class PaddleWebhooks {
  constructor(
    private readonly store: WebhookStore,
    private readonly env: BillingEnv,
  ) {}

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
    const user_id = parseUserId(custom.user_id as string | number | undefined) ?? undefined;
    const eventType = String(value.event_type ?? 'webhook').toLowerCase();
    const isCompleted = eventType.includes('transaction.completed') || eventType.includes('payment.succeeded');

    const event = await this.claimWebhookEvent(value.event_id, value.event_type, payload, user_id);
    if (!event) return { duplicate: true as const };
    try {
      return await this.store.payment(async (tx) => {
        const status = isCompleted && await this.grant(tx, data, event.id, user_id) ? 'completed' : 'logged';
        const processed = { status, processedAt: new Date(), updatedAt: new Date() };
        const claimed = await tx.closeClaim(event.id, processed);
        // Another delivery took over a slow claim and finished first: undo what this one granted.
        if (!claimed) throw DomainError.conflict('Paddle event already processed');
        return { ...event, ...processed };
      });
    } catch (error) {
      // Paddle sends it again: it has to find the event free.
      await this.store.releaseClaim(event.id);
      throw error;
    }
  }

  /**
   * Our own checkout record decides what a payment buys; `custom_data` can be written by whoever
   * opens a checkout in the browser, so without that record the paid price decides how much.
   */
  private async grant(tx: PaymentTx, data: Record<string, unknown>, eventId: number, userId: number | undefined) {
    const custom = (data.custom_data ?? {}) as Record<string, unknown>;
    const actionId = parseEntityId(custom.billing_action_id as string | number | undefined);
    const action = actionId == null ? undefined : await tx.action(actionId);
    const ours = action?.providerActionId && action.providerActionId === String(data.id ?? '') ? action : undefined;
    const record = (ours?.payload ?? {}) as Record<string, unknown>;
    const item = firstPaddleItem(data);
    const tournamentId = ours?.tournament_id
      ?? parseEntityId(custom.tournament_id as string | number | undefined);
    const editions = typeof record.editions === 'number'
      ? record.editions
      : (packOfPriceId(item.priceId, this.env)?.editions ?? 0) * item.quantity;
    if (tournamentId == null || editions <= 0) return false;

    await tx.addCredits({
      tournament_id: tournamentId,
      delta: editions,
      reason: 'purchase',
      // The checkout record when there is one, so one payment sent as two events counts once.
      billing_action_id: ours?.id ?? eventId,
      user_id: userId,
    });
    if (ours) {
      await tx.updateAction(ours.id, {
        status: 'completed',
        processedAt: new Date(),
        updatedAt: new Date(),
        payload: { ...record, paymentStatus: 'paid' },
      });
    }
    return true;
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
    const created = await this.store.claimEvent({
      provider: 'paddle',
      providerActionId,
      type: type ?? 'webhook',
      status: 'processing',
      payload: payload as Record<string, unknown>,
      user_id,
    });
    if (created || providerActionId === undefined) return created ?? null;
    const now = new Date();
    const stale = await this.store.takeStaleClaim(providerActionId, new Date(now.getTime() - WEBHOOK_CLAIM_MS), now);
    if (stale) return stale;
    const status = await this.store.eventStatus(providerActionId);
    // Still being applied, maybe by a process that died: a 2xx would stop Paddle from retrying.
    if (status === 'processing') throw DomainError.conflict('Paddle event is still being processed');
    return null;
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
