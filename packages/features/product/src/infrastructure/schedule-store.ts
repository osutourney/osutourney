import type { Database, DbPair } from '@osutourney/database';
import { scheduleRequests } from '@osutourney/database/product';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { ScheduleStore, ScheduleTx } from '../stores.js';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

function scheduleTx(tx: Tx): ScheduleTx {
  return {
    handle: tx,
    lockTeamLobbies: async (teamId) => tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('qualifier-team'), ${teamId}::int)`,
    ),
    async lockStatus(id) {
      const [current] = await tx.select({ status: scheduleRequests.status }).from(scheduleRequests)
        .where(eq(scheduleRequests.id, id)).for('update').limit(1);
      return current;
    },
    async save(id, values) {
      const [updated] = await tx.update(scheduleRequests).set(values)
        .where(eq(scheduleRequests.id, id)).returning();
      return updated;
    },
  };
}

export function scheduleStore(db: DbPair): ScheduleStore {
  return {
    async request(id) {
      const [row] = await db.dbRead.select().from(scheduleRequests).where(eq(scheduleRequests.id, id)).limit(1);
      return row;
    },
    ofEdition: async (editionId) => db.dbRead.select().from(scheduleRequests)
      .where(eq(scheduleRequests.edition_id, editionId)).orderBy(asc(scheduleRequests.createdAt)),
    async insert(values) {
      const [created] = await db.dbWrite.insert(scheduleRequests).values(values).returning();
      return created;
    },
    async updateInStatus(id, status, values) {
      const [updated] = await db.dbWrite.update(scheduleRequests).set(values)
        .where(and(eq(scheduleRequests.id, id), eq(scheduleRequests.status, status))).returning();
      return updated;
    },
    transaction: (work) => db.dbWrite.transaction((tx) => work(scheduleTx(tx))),
  };
}
