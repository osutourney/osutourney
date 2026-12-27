import { createHmac, timingSafeEqual } from 'node:crypto';
import { parseEntityId, parseUserId } from '@osutourney/contracts';
import { and, desc, eq, lt, lte, or, sql } from 'drizzle-orm';
import {
  billingActions,
  editions,
  entitlements,
  platformMembers,
  staffMembers,
  tournaments,
  users,
  type DbPair,
} from '@osutourney/database';
import { PaddleBillingClient } from './paddle-client.js';
import { toDonationHistoryRow, type DonationHistoryRow } from './history.js';
import {
  DONATION_CENTS,
  DONATION_MONTHS,
  FREE_BANCHO_CONCURRENT_LOBBIES,
  GRACE_DAYS_AFTER_EXPIRY,
  IntervalMonth,
  IntervalYear,
  PlanDonor,
  PlanFree,
  SourceDonation,
  SourceGuildPurchase,
  StatusActive,
  StatusExpired,
  StatusGrace,
  addDays,
  addPaidMonths,
  donationPriceId,
  extractGuildIdsFromPaddleData,
  extractMonthsFromPaddleData,
  extractPriceIdFromPaddleData,
  isEntitlementActive,
  isPaidGuildPlan,
  normalizeGuildPlan,
  normalizePurchaseMonths,
  planFromPriceId,
  priceIdForMonths,
  type BillingInterval,
  type PriceEnv,
} from './plans.js';
import { DomainError } from '@osutourney/domain-kit';

export * from './plans.js';
export * from './paddle-client.js';
export { toDonationHistoryRow, type DonationHistoryRow } from './history.js';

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
const WEBHOOK_CLAIM_MS = 60_000;

function requireUserId(ref: string | number | null | undefined): number {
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

export type ExpirableEntitlement = {
  id: number;
  status: string;
  expiresAt: Date | null;
  graceUntil?: Date | null;
};

export function expiredEntitlementIds<T extends ExpirableEntitlement>(
  rows: T[],
  now = new Date(),
): { enterGrace: number[]; graceExpired: number[] } {
  const enterGrace: number[] = [];
  const graceExpired: number[] = [];
  for (const row of rows) {
    if (row.status === StatusActive && row.expiresAt && row.expiresAt <= now) {
      enterGrace.push(row.id);
      continue;
    }
    if (row.status === StatusGrace && row.graceUntil && row.graceUntil <= now) {
      graceExpired.push(row.id);
    }
  }
  return { enterGrace, graceExpired };
}

export class BillingService {
  constructor(
    private readonly db: DbPair,
    private readonly env: BillingEnv,
    private readonly notifier?: BillingNotifier,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  /** No separate payments API — guild entitlement is the paid access unit. */
  async getGuildEntitlement(guild_id: string) {
    if (!guild_id) return null;
    const [row] = await this.db.dbRead
      .select()
      .from(entitlements)
      .where(eq(entitlements.guild_id, guild_id))
      .limit(1);
    if (!row) return null;
    // Quiet rewrite of legacy paid labels to canonical donor.
    if (row.plan !== PlanFree && row.plan !== PlanDonor && isPaidGuildPlan(row.plan)) {
      const [updated] = await this.db.dbWrite
        .update(entitlements)
        .set({ plan: PlanDonor, updatedAt: new Date() })
        .where(eq(entitlements.id, row.id))
        .returning();
      return updated ?? row;
    }
    return row;
  }

  /** True when the guild has an active (or grace) donation entitlement. */
  async guildHasDonorAccess(guild_id: string, now = new Date()): Promise<boolean> {
    const row = await this.getGuildEntitlement(guild_id);
    return isEntitlementActive(row, now);
  }

  /** Alias kept for older callers — means donor access, not a separate Pro SKU. */
  async guildHasPro(guild_id: string): Promise<boolean> {
    return this.guildHasDonorAccess(guild_id);
  }

  async assertGuildDonor(guild_id: string): Promise<void> {
    if (!(await this.guildHasDonorAccess(guild_id))) {
      throw DomainError.forbidden('donation_required');
    }
  }

  /** Alias for assertGuildDonor. */
  async assertGuildPro(guild_id: string): Promise<void> {
    return this.assertGuildDonor(guild_id);
  }

  async getGuildPlanCode(guild_id: string): Promise<string> {
    return (await this.guildHasDonorAccess(guild_id)) ? PlanDonor : PlanFree;
  }

  /**
   * Bancho concurrent lobby limit for a guild: free = 1, donor = env cap.
   */
  async banchoConcurrentLimit(guild_id: string): Promise<number> {
    if (await this.guildHasDonorAccess(guild_id)) {
      const fromEnv = this.env.BANCHO_MAX_CONCURRENT_LOBBIES;
      if (typeof fromEnv === 'number' && fromEnv > 0) return fromEnv;
      return 4;
    }
    return FREE_BANCHO_CONCURRENT_LOBBIES;
  }

  async upsertEntitlement(input: {
    guild_id: string;
    plan: string;
    status?: string;
    expiresAt?: Date | null;
    billingInterval?: BillingInterval | null;
    graceUntil?: Date | null;
    paymentStatus?: string | null;
    cancelsOn?: Date | null;
    source?: string;
    user_id?: number | null;
  }) {
    if (!input.guild_id) throw DomainError.invalid('guild_id is required');
    const plan = normalizeGuildPlan(input.plan);
    const status = input.status ?? StatusActive;
    const [saved] = await this.db.dbWrite
      .insert(entitlements)
      .values({
        guild_id: input.guild_id,
        user_id: input.user_id ?? null,
        plan,
        status,
        key: `guild:${input.guild_id}`,
        source: input.source ?? SourceGuildPurchase,
        expiresAt: input.expiresAt,
        billingInterval: input.billingInterval,
        graceUntil: input.graceUntil,
        paymentStatus: input.paymentStatus,
        cancelsOn: input.cancelsOn,
      })
      .onConflictDoUpdate({
        target: entitlements.guild_id,
        set: {
          plan,
          status,
          expiresAt: input.expiresAt,
          billingInterval: input.billingInterval,
          graceUntil: input.graceUntil,
          paymentStatus: input.paymentStatus,
          cancelsOn: input.cancelsOn,
          user_id: input.user_id === undefined ? undefined : input.user_id,
          source: input.source ?? SourceGuildPurchase,
          updatedAt: new Date(),
        },
      })
      .returning();
    if (!saved) throw new Error('Entitlement could not be saved');
    return saved;
  }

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

  private async stackExpiresAt(guild_id: string, months: number, now: Date): Promise<Date> {
    const existing = await this.getGuildEntitlement(guild_id);
    const base = existing?.expiresAt && existing.expiresAt > now ? existing.expiresAt : now;
    return addPaidMonths(base, months);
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
    const existing = await this.getGuildEntitlement(guild_id);
    if (!existing) throw DomainError.notFound('Guild entitlement not found');
    const endsAt = existing.expiresAt ?? new Date();
    const entitlement = await this.upsertEntitlement({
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
  async forceExtend(guild_id: string, months: number, actor_id?: string | number) {
    if (months < 1) throw DomainError.invalid('months must be >= 1');
    const now = new Date();
    const endsAt = await this.stackExpiresAt(guild_id, months, now);
    const entitlement = await this.upsertEntitlement({
      guild_id,
      plan: PlanDonor,
      status: StatusActive,
      expiresAt: endsAt,
      graceUntil: null,
      cancelsOn: null,
      paymentStatus: 'paid',
      source: actor_id == null ? SourceDonation : 'ops_extend',
      user_id: actor_id == null ? undefined : (parseUserId(actor_id) ?? undefined),
      billingInterval: IntervalMonth,
    });
    const actorUserId = actor_id == null ? undefined : parseUserId(actor_id) ?? undefined;
    const [action] = await this.db.dbWrite
      .insert(billingActions)
      .values({
        user_id: actorUserId,
        entitlement_id: entitlement.id,
        provider: actor_id == null ? 'paddle' : 'ops',
        type: 'ops_extend',
        status: 'completed',
        payload: { guild_id, months },
        processedAt: now,
      })
      .returning();
    return { action, entitlement };
  }

  async getByActionId(actionId: string | number) {
    const id = parseEntityId(actionId);
    if (id == null) return null;
    const [row] = await this.db.dbRead
      .select()
      .from(billingActions)
      .where(eq(billingActions.id, id))
      .limit(1);
    return row ?? null;
  }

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
      let entitlementId: number | undefined;
      let status = 'logged';
      if (isCompleted) {
        const billingActionId = parseEntityId(custom.billing_action_id as string | number | undefined);
        const { guildIds, months } = await this.donationOf(data, billingActionId);
        for (const guildId of guildIds) {
          entitlementId = (await this.forceExtend(guildId, months, user_id)).entitlement.id;
          status = 'completed';
        }
        if (billingActionId != null && status === 'completed') {
          await this.markDonationPaid(billingActionId, entitlementId, value.event_type);
        }
      }
      const processed = { status, entitlement_id: entitlementId, processedAt: new Date(), updatedAt: new Date() };
      await this.db.dbWrite.update(billingActions).set(processed).where(eq(billingActions.id, event.id));
      return { ...event, ...processed };
    } catch (error) {
      // Paddle sends it again: it has to find the event free.
      await this.db.dbWrite.delete(billingActions).where(eq(billingActions.id, event.id));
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
    return stale ?? null;
  }

  /**
   * What a payment buys. Our own checkout record decides; `custom_data` can be written by whoever
   * opens a checkout in the browser, so without that record the price decides, for one server.
   */
  private async donationOf(data: Record<string, unknown>, billingActionId: number | null) {
    const action = billingActionId == null ? null : await this.getByActionId(billingActionId);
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

  private async markDonationPaid(id: number, entitlement_id: number | undefined, webhookEvent: string | undefined) {
    const payload = (await this.getByActionId(id))?.payload as Record<string, unknown> | undefined;
    await this.db.dbWrite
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

  private async discordIdForUser(user_id: number): Promise<string | null> {
    const [user] = await this.db.dbRead
      .select({ discordId: users.discordId })
      .from(users)
      .where(eq(users.id, user_id))
      .limit(1);
    return user?.discordId ?? null;
  }

  /** Move expired actives into grace, then expire; optional DMs. */
  async reconcileEntitlements(now = new Date()) {
    const rows = await this.db.dbRead.select().from(entitlements);
    const { enterGrace, graceExpired } = expiredEntitlementIds(rows, now);
    let reminders = 0;

    for (const id of enterGrace) {
      const row = rows.find((entry) => entry.id === id);
      if (!row) continue;
      const graceUntil = addDays(now, GRACE_DAYS_AFTER_EXPIRY);
      // A donation may have arrived since the read: it wins.
      const [changed] = await this.db.dbWrite
        .update(entitlements)
        .set({ status: StatusGrace, graceUntil, updatedAt: now })
        .where(and(eq(entitlements.id, id), eq(entitlements.status, row.status), lte(entitlements.expiresAt, now)))
        .returning({ id: entitlements.id });
      if (!changed) continue;
      if (this.notifier && row.user_id != null && row.guild_id) {
        await this.notifier({
          user_id: String(row.user_id),
          discord_id: await this.discordIdForUser(row.user_id),
          template: 'billing_grace',
          guild_id: row.guild_id,
          expiresAt: row.expiresAt?.toISOString() ?? null,
          graceUntil: graceUntil.toISOString(),
        });
        reminders += 1;
      }
    }

    for (const id of graceExpired) {
      const row = rows.find((entry) => entry.id === id);
      if (!row) continue;
      const [changed] = await this.db.dbWrite
        .update(entitlements)
        .set({ status: StatusExpired, plan: PlanFree, updatedAt: now })
        .where(and(eq(entitlements.id, id), eq(entitlements.status, row.status)))
        .returning({ id: entitlements.id });
      if (!changed) continue;
      if (this.notifier && row.user_id != null && row.guild_id) {
        await this.notifier({
          user_id: String(row.user_id),
          discord_id: await this.discordIdForUser(row.user_id),
          template: 'billing_expired',
          guild_id: row.guild_id,
          expiresAt: row.expiresAt?.toISOString() ?? null,
        });
        reminders += 1;
      }
    }

    return {
      enterGrace: enterGrace.length,
      graceExpired: graceExpired.length,
      reminders,
      deferred: false as const,
    };
  }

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

export function expiredActiveIds(
  rows: Array<{ id: number; status: string; expiresAt: Date | null }>,
  now = new Date(),
) {
  return expiredEntitlementIds(rows, now).enterGrace;
}
