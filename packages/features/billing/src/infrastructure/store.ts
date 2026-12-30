import type { Database, DbPair } from '@osutourney/database';
import { billingActions, entitlements } from '@osutourney/database/billing';
import { and, desc, eq, lt, lte, or, sql } from 'drizzle-orm';
import type {
  ActionStore, BillingStore, EntitlementStore, EntitlementWrites, Extensions, ExtensionTx, PaymentTx, WebhookStore,
} from '../stores.js';
import { StatusActive, StatusGrace } from '../domain/plans.js';

/** The primary connection, or a transaction already open on it. */
type Writer = Pick<Database, 'select' | 'insert' | 'update' | 'execute' | 'transaction'>;

async function entitlementOf(db: Pick<Database, 'select'>, guildId: string) {
  const [row] = await db.select().from(entitlements).where(eq(entitlements.guild_id, guildId)).limit(1);
  return row;
}

async function actionById(db: Pick<Database, 'select'>, id: number) {
  const [row] = await db.select().from(billingActions).where(eq(billingActions.id, id)).limit(1);
  return row;
}

function entitlementWrites(db: Writer): EntitlementWrites {
  return {
    async saveEntitlement(values, change) {
      const [saved] = await db
        .insert(entitlements)
        .values(values)
        .onConflictDoUpdate({ target: entitlements.guild_id, set: change })
        .returning();
      return saved;
    },
  };
}

function extensions(db: Writer): Extensions {
  return {
    transaction: (work) => db.transaction((tx) => work(extensionTx(tx))),
  };
}

function extensionTx(tx: Writer): ExtensionTx {
  return {
    ...entitlementWrites(tx),
    async lockGuild(guildId) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('guild-entitlement'), hashtext(${guildId}))`);
    },
    entitlement: (guildId) => entitlementOf(tx, guildId),
    async insertAction(values) {
      const [action] = await tx.insert(billingActions).values(values).returning();
      return action;
    },
  };
}

function entitlementStore(db: DbPair): EntitlementStore {
  return {
    ...entitlementWrites(db.dbWrite),
    ...extensions(db.dbWrite),
    entitlement: (guildId) => entitlementOf(db.dbRead, guildId),
    entitlements: () => db.dbRead.select().from(entitlements),
    async setPlan(id, plan) {
      const [updated] = await db.dbWrite
        .update(entitlements)
        .set({ plan, updatedAt: new Date() })
        .where(eq(entitlements.id, id))
        .returning();
      return updated;
    },
    async markCanceled(guildId, userId) {
      const [saved] = await db.dbWrite
        .update(entitlements)
        .set({
          status: sql`case when ${entitlements.status} = ${StatusGrace} then ${StatusGrace} else ${StatusActive} end`,
          cancelsOn: sql`coalesce(${entitlements.expiresAt}, now())`,
          expiresAt: sql`coalesce(${entitlements.expiresAt}, now())`,
          paymentStatus: 'canceled',
          user_id: sql`coalesce(${entitlements.user_id}, ${userId})`,
          updatedAt: new Date(),
        })
        .where(eq(entitlements.guild_id, guildId))
        .returning();
      return saved;
    },
    async enterGrace(id, status, now, patch) {
      const [changed] = await db.dbWrite
        .update(entitlements)
        .set(patch)
        .where(and(eq(entitlements.id, id), eq(entitlements.status, status), lte(entitlements.expiresAt, now)))
        .returning({ id: entitlements.id });
      return Boolean(changed);
    },
    async changeEntitlement(id, status, patch) {
      const [changed] = await db.dbWrite
        .update(entitlements)
        .set(patch)
        .where(and(eq(entitlements.id, id), eq(entitlements.status, status)))
        .returning({ id: entitlements.id });
      return Boolean(changed);
    },
  };
}

function actionStore(db: DbPair): ActionStore {
  return {
    action: (id) => actionById(db.dbRead, id),
    async insertAction(values) {
      const [action] = await db.dbWrite.insert(billingActions).values(values).returning();
      return action;
    },
    async updateAction(id, patch) {
      const [updated] = await db.dbWrite
        .update(billingActions)
        .set(patch)
        .where(eq(billingActions.id, id))
        .returning();
      return updated;
    },
    actionsOf: (userId) => db.dbRead.select().from(billingActions).where(eq(billingActions.user_id, userId)),
    actions: () => db.dbRead.select().from(billingActions),
    actionsForGuild: (guildId) => db.dbRead
      .select()
      .from(billingActions)
      .where(
        or(
          sql`${billingActions.payload}->>'guild_id' = ${guildId}`,
          sql`${billingActions.payload}->'guild_ids' @> ${JSON.stringify([guildId])}::jsonb`,
        ),
      )
      .orderBy(desc(billingActions.createdAt))
      .limit(100),
  };
}

function paymentTx(tx: Writer): PaymentTx {
  return {
    ...extensions(tx),
    action: (id) => actionById(tx, id),
    async updateAction(id, patch) {
      await tx.update(billingActions).set(patch).where(eq(billingActions.id, id));
    },
    async closeClaim(id, patch) {
      const claimed = await tx.update(billingActions).set(patch)
        .where(and(eq(billingActions.id, id), eq(billingActions.status, 'processing')))
        .returning();
      return claimed.length > 0;
    },
  };
}

function webhookStore(db: DbPair): WebhookStore {
  const ofEvent = (eventId: string) =>
    and(eq(billingActions.provider, 'paddle'), eq(billingActions.providerActionId, eventId));
  return {
    async claimEvent(values) {
      const [created] = await db.dbWrite.insert(billingActions).values(values).onConflictDoNothing().returning();
      return created;
    },
    async takeStaleClaim(eventId, staleBefore, now) {
      const [stale] = await db.dbWrite
        .update(billingActions)
        .set({ updatedAt: now })
        .where(and(
          ofEvent(eventId),
          eq(billingActions.status, 'processing'),
          lt(billingActions.updatedAt, staleBefore),
        ))
        .returning();
      return stale;
    },
    async eventStatus(eventId) {
      const [current] = await db.dbWrite.select({ status: billingActions.status }).from(billingActions)
        .where(ofEvent(eventId))
        .limit(1);
      return current?.status;
    },
    async releaseClaim(id) {
      await db.dbWrite.delete(billingActions)
        .where(and(eq(billingActions.id, id), eq(billingActions.status, 'processing')));
    },
    payment: (work) => db.dbWrite.transaction((tx) => work(paymentTx(tx))),
  };
}

/** The billing tables over a database. */
export function createBillingStore(db: DbPair): BillingStore {
  return { entitlements: entitlementStore(db), actions: actionStore(db), webhooks: webhookStore(db) };
}
