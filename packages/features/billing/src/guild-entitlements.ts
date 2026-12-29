import { parseEntityId, parseUserId } from '@osutourney/contracts/ids';
import { and, eq, lte, sql } from 'drizzle-orm';
import { billingActions, entitlements, users, type Database, type DbPair } from '@osutourney/database';
import {
  FREE_BANCHO_CONCURRENT_LOBBIES,
  GRACE_DAYS_AFTER_EXPIRY,
  IntervalMonth,
  PlanDonor,
  PlanFree,
  SourceDonation,
  SourceGuildPurchase,
  StatusActive,
  StatusExpired,
  StatusGrace,
  addDays,
  addPaidMonths,
  isEntitlementActive,
  isPaidGuildPlan,
  normalizeGuildPlan,
  type BillingInterval,
} from './plans.js';
import { DomainError } from '@osutourney/domain-kit';
import { type BillingEnv, type BillingNotifier } from './billing-types.js';
import { expiredEntitlementIds } from './entitlement-expiry.js';

/** The primary connection, or a transaction already open on it. */
export type Writer = Pick<Database, 'select' | 'insert' | 'update' | 'transaction'>;

/** What each Discord guild is entitled to, and how donations extend it. */
export class GuildEntitlements {
  constructor(
    private readonly db: DbPair,
    private readonly env: BillingEnv,
    private readonly notifier?: BillingNotifier,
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

  /** When donor access ended; `null` while the server has it. */
  async donorLapsedAt(guild_id: string, now = new Date()): Promise<Date | null> {
    const row = await this.getGuildEntitlement(guild_id);
    if (isEntitlementActive(row, now)) return null;
    if (!row) return new Date(0);
    // A revoked donation may still carry a future end: it lapsed when it was revoked.
    return row.expiresAt && row.expiresAt <= now ? row.expiresAt : row.updatedAt;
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
  }, db: Writer = this.db.dbWrite) {
    if (!input.guild_id) throw DomainError.invalid('guild_id is required');
    const plan = normalizeGuildPlan(input.plan);
    const status = input.status ?? StatusActive;
    const [saved] = await db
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

  /**
   * Extend prepaid months (platform operators only). Payments of one server stack: each reads
   * the expiry the previous one wrote, under a lock that also covers a server with no row yet.
   */
  async forceExtend(guild_id: string, months: number, actor_id?: string | number, within: Writer = this.db.dbWrite) {
    if (months < 1) throw DomainError.invalid('months must be >= 1');
    const actorUserId = actor_id == null ? undefined : parseUserId(actor_id) ?? undefined;
    return within.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('guild-entitlement'), hashtext(${guild_id}))`);
      const [existing] = await tx.select().from(entitlements).where(eq(entitlements.guild_id, guild_id)).limit(1);
      const now = new Date();
      const base = existing?.expiresAt && existing.expiresAt > now ? existing.expiresAt : now;
      const entitlement = await this.upsertEntitlement({
        guild_id,
        plan: PlanDonor,
        status: StatusActive,
        expiresAt: addPaidMonths(base, months),
        graceUntil: null,
        cancelsOn: null,
        paymentStatus: 'paid',
        source: actor_id == null ? SourceDonation : 'ops_extend',
        user_id: actorUserId,
        billingInterval: IntervalMonth,
      }, tx);
      const [action] = await tx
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
    });
  }

  /** Marks the cancellation without rewriting the paid time, which a payment may be extending. */
  async markCanceled(guild_id: string, user_id: number) {
    const [saved] = await this.db.dbWrite
      .update(entitlements)
      .set({
        status: sql`case when ${entitlements.status} = ${StatusGrace} then ${StatusGrace} else ${StatusActive} end`,
        cancelsOn: sql`coalesce(${entitlements.expiresAt}, now())`,
        expiresAt: sql`coalesce(${entitlements.expiresAt}, now())`,
        paymentStatus: 'canceled',
        user_id: sql`coalesce(${entitlements.user_id}, ${user_id})`,
        updatedAt: new Date(),
      })
      .where(eq(entitlements.guild_id, guild_id))
      .returning();
    return saved ?? null;
  }

  async getByActionId(actionId: string | number, db: Pick<Database, 'select'> = this.db.dbRead) {
    const id = parseEntityId(actionId);
    if (id == null) return null;
    const [row] = await db
      .select()
      .from(billingActions)
      .where(eq(billingActions.id, id))
      .limit(1);
    return row ?? null;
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
}
