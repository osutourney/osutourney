import type { Database, DbPair } from '@osutourney/database';
import { billingActions, editionLicenses, licenseCredits } from '@osutourney/database/billing';
import { and, count, desc, eq, lt, sql, sum } from 'drizzle-orm';
import type {
  ActionStore, BillingStore, LicenseReads, LicenseStore, LicenseTx, NewLicenseCredit, PaymentTx, WebhookStore,
} from '../stores.js';

/** The primary connection, or a transaction already open on it. */
type Writer = Pick<Database, 'select' | 'insert' | 'update' | 'execute'>;
type Reader = Pick<Database, 'select'>;

async function actionById(db: Reader, id: number) {
  const [row] = await db.select().from(billingActions).where(eq(billingActions.id, id)).limit(1);
  return row;
}

function licenseReads(db: Reader): LicenseReads {
  return {
    async license(editionId) {
      const [row] = await db.select().from(editionLicenses).where(eq(editionLicenses.edition_id, editionId)).limit(1);
      return row;
    },
    async freeUsed(tournamentId, year) {
      const [row] = await db.select({ value: count() }).from(editionLicenses).where(and(
        eq(editionLicenses.tournament_id, tournamentId),
        eq(editionLicenses.year, year),
        eq(editionLicenses.tier, 'free'),
      ));
      return Number(row?.value ?? 0);
    },
    async balance(tournamentId) {
      const [row] = await db.select({ value: sum(licenseCredits.delta) }).from(licenseCredits)
        .where(eq(licenseCredits.tournament_id, tournamentId));
      return Number(row?.value ?? 0);
    },
  };
}

async function addCredits(db: Pick<Database, 'insert'>, values: NewLicenseCredit) {
  await db.insert(licenseCredits).values(values).onConflictDoNothing();
}

function licenseTx(tx: Writer): LicenseTx {
  return {
    ...licenseReads(tx),
    async insertLicense(values) {
      const [row] = await tx.insert(editionLicenses).values(values).returning();
      return row;
    },
    async setFull(editionId) {
      await tx.update(editionLicenses).set({ tier: 'full' }).where(eq(editionLicenses.edition_id, editionId));
    },
    addCredits: (values) => addCredits(tx, values),
  };
}

function licenseStore(db: DbPair): LicenseStore {
  return {
    ...licenseReads(db.dbRead),
    licensesOf: (tournamentId) => db.dbRead.select().from(editionLicenses)
      .where(eq(editionLicenses.tournament_id, tournamentId))
      .orderBy(desc(editionLicenses.activatedAt)),
    addCredits: (values) => addCredits(db.dbWrite, values),
    locked: (tournamentId, work) => db.dbWrite.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('tournament-license'), ${tournamentId}::int)`);
      return work(licenseTx(tx));
    }),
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
      const [updated] = await db.dbWrite.update(billingActions).set(patch).where(eq(billingActions.id, id)).returning();
      return updated;
    },
    purchasesOf: (tournamentId) => db.dbRead.select().from(billingActions)
      .where(and(eq(billingActions.tournament_id, tournamentId), eq(billingActions.type, 'license_purchase')))
      .orderBy(desc(billingActions.createdAt))
      .limit(100),
  };
}

function paymentTx(tx: Writer): PaymentTx {
  return {
    action: (id) => actionById(tx, id),
    async updateAction(id, patch) {
      await tx.update(billingActions).set(patch).where(eq(billingActions.id, id));
    },
    addCredits: (values) => addCredits(tx, values),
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
  return { licenses: licenseStore(db), actions: actionStore(db), webhooks: webhookStore(db) };
}
