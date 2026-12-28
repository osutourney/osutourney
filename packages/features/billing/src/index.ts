import { parseUserId } from '@osutourney/contracts';
import { and, desc, eq, or, sql } from 'drizzle-orm';
import { billingActions, editions, platformMembers, staffMembers, tournaments, type DbPair } from '@osutourney/database';
import { PaddleBillingClient } from './paddle-client.js';
import { toDonationHistoryRow, type DonationHistoryRow } from './history.js';
import {
  DONATION_CENTS,
  DONATION_MONTHS,
  IntervalYear,
  PlanDonor,
  StatusActive,
  StatusGrace,
  donationPriceId,
  normalizePurchaseMonths,
  planFromPriceId,
  priceIdForMonths,
} from './plans.js';
import { DomainError } from '@osutourney/domain-kit';
import { type BillingEnv, requireUserId, type BillingNotifier, type SubscribeInput } from './billing-types.js';
import { GuildEntitlements } from './guild-entitlements.js';
import { PaddleWebhooks } from './paddle-webhooks.js';
export { expiredEntitlementIds, expiredActiveIds } from './entitlement-expiry.js';
export type { ExpirableEntitlement } from './entitlement-expiry.js';
export type { BillingEnv, BillingNotifier, SubscribeInput } from './billing-types.js';

export * from './plans.js';
export * from './paddle-client.js';
export { toDonationHistoryRow, type DonationHistoryRow } from './history.js';

export class BillingService {
  private readonly entitlements: GuildEntitlements;
  private readonly webhooks: PaddleWebhooks;

  constructor(
    private readonly db: DbPair,
    private readonly env: BillingEnv,
    private readonly notifier?: BillingNotifier,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.entitlements = new GuildEntitlements(this.db, this.env, this.notifier);
    this.webhooks = new PaddleWebhooks(this.db, this.env, this.entitlements);
  }
  /** No separate payments API — guild entitlement is the paid access unit. */
  getGuildEntitlement: GuildEntitlements['getGuildEntitlement'] = (...args) => this.entitlements.getGuildEntitlement(...args);
  /** True when the guild has an active (or grace) donation entitlement. */
  guildHasDonorAccess: GuildEntitlements['guildHasDonorAccess'] = (...args) => this.entitlements.guildHasDonorAccess(...args);
  /** Alias kept for older callers — means donor access, not a separate Pro SKU. */
  guildHasPro: GuildEntitlements['guildHasPro'] = (...args) => this.entitlements.guildHasPro(...args);
  assertGuildDonor: GuildEntitlements['assertGuildDonor'] = (...args) => this.entitlements.assertGuildDonor(...args);
  /** Alias for assertGuildDonor. */
  assertGuildPro: GuildEntitlements['assertGuildPro'] = (...args) => this.entitlements.assertGuildPro(...args);
  getGuildPlanCode: GuildEntitlements['getGuildPlanCode'] = (...args) => this.entitlements.getGuildPlanCode(...args);
  /**
   * Bancho concurrent lobby limit for a guild: free = 1, donor = env cap.
   */
  banchoConcurrentLimit: GuildEntitlements['banchoConcurrentLimit'] = (...args) => this.entitlements.banchoConcurrentLimit(...args);
  upsertEntitlement: GuildEntitlements['upsertEntitlement'] = (...args) => this.entitlements.upsertEntitlement(...args);

  private resolveGuildIds(input: SubscribeInput): string[] {
    const fromList = (input.guild_ids ?? []).map((id) => id.trim()).filter(Boolean);
    if (fromList.length) return [...new Set(fromList)];
    if (input.guild_id?.trim()) return [input.guild_id.trim()];
    throw DomainError.invalid('guild_id or guild_ids is required');
  }

  private resolveMonths(input: SubscribeInput): number {
    if (typeof input.months === 'number') return normalizePurchaseMonths(input.months);
    if (input.billingInterval === IntervalYear) return 12;
    return DONATION_MONTHS;
  }

  private frontendBase(): string {
    return (this.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  }

  /**
   * Start a Paddle checkout for a $5 / 30-day donation on the selected guild(s).
   */
  async startSubscribe(input: SubscribeInput) {
    if (!this.env.PADDLE_API_KEY?.trim() || !this.env.PADDLE_CLIENT_TOKEN?.trim()) {
      throw DomainError.upstream('Donations are not available right now', 'BILLING_NOT_CONFIGURED');
    }
    const guildIds = this.resolveGuildIds(input);
    const months = this.resolveMonths(input);
    const priceId = priceIdForMonths(months, this.env) || donationPriceId(this.env);
    if (!priceId) {
      throw DomainError.upstream('Donations are not available right now', 'BILLING_NOT_CONFIGURED');
    }

    const actorId = requireUserId(input.user_id);
    // A 1-month price is charged once per month and server; a 12-month one, once per server.
    const monthsPerUnit = planFromPriceId(priceId, this.env)?.months ?? DONATION_MONTHS;
    const quantity = Math.ceil(months / monthsPerUnit) * guildIds.length;
    const amountCents = DONATION_CENTS * months * guildIds.length;

    const [action] = await this.db.dbWrite
      .insert(billingActions)
      .values({
        user_id: actorId,
        provider: 'paddle',
        type: 'subscribe_donation',
        status: 'pending',
        payload: {
          guild_id: guildIds[0],
          guild_ids: guildIds,
          months,
          amountCents,
          planCode: PlanDonor,
          clientActionKey: input.clientActionKey ?? null,
        },
      })
      .returning();
    if (!action) throw new Error('Billing action could not be created');

    const successPath = input.successPath ?? '/es/billing?donated=1';
    const client = new PaddleBillingClient(
      {
        apiKey: this.env.PADDLE_API_KEY,
        apiUrl: this.env.PADDLE_API_URL,
      },
      this.fetchImpl,
    );
    const checkout = await client.createCheckoutTransaction({
      priceId,
      guild_id: guildIds[0]!,
      guild_ids: guildIds,
      months,
      user_id: actorId,
      actionId: action.id,
      quantity,
      checkoutPageUrl: `${this.frontendBase()}/checkout`,
    });

    const [updated] = await this.db.dbWrite
      .update(billingActions)
      .set({
        providerActionId: checkout.transactionId,
        payload: {
          ...(action.payload as Record<string, unknown>),
          checkoutUrl: checkout.checkoutUrl,
          transactionId: checkout.transactionId,
        },
        updatedAt: new Date(),
      })
      .where(eq(billingActions.id, action.id))
      .returning();

    return {
      status: 'pending' as const,
      message: 'Checkout created',
      action: updated ?? action,
      entitlement: null,
      entitlements: [],
      stubMode: false as const,
      checkoutUrl: checkout.checkoutUrl,
      url: checkout.checkoutUrl,
      /** What the web needs to open Paddle's payment form over the page. */
      paddle: {
        clientToken: this.env.PADDLE_CLIENT_TOKEN,
        transactionId: checkout.transactionId,
        successUrl: `${this.frontendBase()}${successPath.startsWith('/') ? successPath : `/${successPath}`}`,
      },
      months,
      amountCents,
    };
  }

  /** Mark cancel intent; donor access continues until expiresAt then short grace. */
  async startCancel(user_id: string | number, guild_id: string) {
    if (!guild_id) throw DomainError.invalid('guild_id is required');
    const actorId = requireUserId(user_id);
    const existing = await this.entitlements.getGuildEntitlement(guild_id);
    if (!existing) throw DomainError.notFound('Guild entitlement not found');
    const endsAt = existing.expiresAt ?? new Date();
    const entitlement = await this.entitlements.upsertEntitlement({
      guild_id,
      plan: existing.plan,
      status: existing.status === StatusGrace ? StatusGrace : StatusActive,
      expiresAt: endsAt,
      graceUntil: existing.graceUntil,
      cancelsOn: endsAt,
      paymentStatus: 'canceled',
      user_id: existing.user_id ?? actorId,
    });
    const [action] = await this.db.dbWrite
      .insert(billingActions)
      .values({
        user_id: actorId,
        entitlement_id: entitlement.id,
        provider: 'paddle',
        type: 'cancel_guild',
        status: 'completed',
        payload: { guild_id, endsAt: endsAt.toISOString() },
        processedAt: new Date(),
      })
      .returning();
    return { action, entitlement };
  }

  cancel(input: { user_id?: number; guild_id: string }) {
    return this.startCancel(input.user_id ?? '', input.guild_id);
  }

  async me(user_id: string | number) {
    const uid = requireUserId(user_id);
    const actions = await this.listForUser(uid);
    return {
      user: null as null,
      recentActions: actions.map((act) => {
        const payload = (act.payload ?? {}) as Record<string, unknown>;
        return {
          actionId: act.id,
          kind: act.type,
          status: act.status,
          paymentStatus: payload.paymentStatus ?? null,
          guildId: payload.guild_id ?? null,
          guildIds: payload.guild_ids ?? null,
          months: payload.months ?? null,
          cancelsOn: payload.cancelsOn ?? null,
          checkoutUrl: payload.checkoutUrl ?? null,
        };
      }),
    };
  }
  /** Extend prepaid months (platform operators only). */
  forceExtend: GuildEntitlements['forceExtend'] = (...args) => this.entitlements.forceExtend(...args);
  getByActionId: GuildEntitlements['getByActionId'] = (...args) => this.entitlements.getByActionId(...args);

  async listForUser(user_id: string | number) {
    const id = requireUserId(user_id);
    return this.db.dbRead
      .select()
      .from(billingActions)
      .where(eq(billingActions.user_id, id));
  }

  async listActions() {
    return this.db.dbRead.select().from(billingActions);
  }

  /** Donation attempts and payments that targeted this guild, newest first. */
  async listGuildHistory(guild_id: string): Promise<DonationHistoryRow[]> {
    if (!guild_id) return [];
    const rows = await this.db.dbRead
      .select()
      .from(billingActions)
      .where(
        or(
          sql`${billingActions.payload}->>'guild_id' = ${guild_id}`,
          sql`${billingActions.payload}->'guild_ids' @> ${JSON.stringify([guild_id])}::jsonb`,
        ),
      )
      .orderBy(desc(billingActions.createdAt))
      .limit(100);
    return rows.map(toDonationHistoryRow);
  }
  /**
   * Activate / extend donor entitlements on completed Paddle transactions.
   */
  handlePaddleWebhook: PaddleWebhooks['handlePaddleWebhook'] = (...args) => this.webhooks.handlePaddleWebhook(...args);
  /** Move expired actives into grace, then expire; optional DMs. */
  reconcileEntitlements: GuildEntitlements['reconcileEntitlements'] = (...args) => this.entitlements.reconcileEntitlements(...args);

  async assertGuildAccess(user_id: string | number, guild_id: string): Promise<boolean> {
    const uid = parseUserId(user_id);
    if (uid == null) return false;
    const [member] = await this.db.dbRead
      .select({ id: platformMembers.id })
      .from(platformMembers)
      .where(and(eq(platformMembers.user_id, uid), eq(platformMembers.active, true)))
      .limit(1);
    if (member) return true;

    const [staff] = await this.db.dbRead
      .select({ id: staffMembers.id })
      .from(staffMembers)
      .innerJoin(editions, eq(staffMembers.edition_id, editions.id))
      .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
      .where(
        and(
          eq(staffMembers.user_id, uid),
          eq(staffMembers.active, true),
          eq(tournaments.guild_id, guild_id),
        ),
      )
      .limit(1);
    if (staff) return true;

    return false;
  }
}
