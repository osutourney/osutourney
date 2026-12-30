import type { Database, DbPair } from '@osutourney/database';
import {
  billingActions, editionLicenses, licenseCredits, licensePerks, licenseSupporters,
} from '@osutourney/database/billing';
import { and, asc, count, desc, eq, lt, sql, sum } from 'drizzle-orm';
import type {
  ActionStore, BillingStore, LicenseReads, LicenseStore, LicenseTx, NewLicenseCredit, PaymentTx, PerkStore,
  WebhookStore,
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

/** The perk tables over a database. */
export function createPerkStore(db: DbPair): PerkStore {
  return {
    perks: () => db.dbRead.select().from(licensePerks).orderBy(asc(licensePerks.id)),
    async insertPerk(values) {
      const [row] = await db.dbWrite.insert(licensePerks).values(values).returning();
      return row;
    },
    async updatePerk(id, patch) {
      const [row] = await db.dbWrite.update(licensePerks).set({ ...patch, updatedAt: new Date() })
        .where(eq(licensePerks.id, id)).returning();
      return row;
    },
    async deletePerk(id) {
      const [row] = await db.dbWrite.delete(licensePerks).where(eq(licensePerks.id, id)).returning();
      return row;
    },
    supporters: () => db.dbRead
      .select({ tournament_id: licenseSupporters.tournament_id, note: licenseSupporters.note })
      .from(licenseSupporters)
      .orderBy(asc(licenseSupporters.id)),
    async isSupporter(tournamentId) {
      const rows = await db.dbRead.select({ id: licenseSupporters.id }).from(licenseSupporters)
        .where(eq(licenseSupporters.tournament_id, tournamentId)).limit(1);
      return rows.length > 0;
    },
    async addSupporter(values) {
      await db.dbWrite.insert(licenseSupporters).values(values)
        .onConflictDoUpdate({ target: licenseSupporters.tournament_id, set: { note: values.note } });
    },
    async removeSupporter(tournamentId) {
      const rows = await db.dbWrite.delete(licenseSupporters)
        .where(eq(licenseSupporters.tournament_id, tournamentId)).returning();
      return rows.length > 0;
    },
  };
}

/** The billing tables over a database. */
export function createBillingStore(db: DbPair): BillingStore {
  return { licenses: licenseStore(db), actions: actionStore(db), webhooks: webhookStore(db) };
}
