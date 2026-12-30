import type { DbPair } from '@osutourney/database';
import { stagingAccess } from '@osutourney/database/staging-access';
import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import type { StagingAccessStore } from '../stores.js';

/** The staging access table over a database. */
export function createStagingAccessStore(db: DbPair): StagingAccessStore {
  return {
    grants: () => db.dbRead.select().from(stagingAccess).orderBy(desc(stagingAccess.createdAt)),
    async activeGrant(userId, now) {
      const [grant] = await db.dbRead.select().from(stagingAccess).where(and(
        eq(stagingAccess.user_id, userId),
        isNull(stagingAccess.revokedAt),
        or(isNull(stagingAccess.expiresAt), gt(stagingAccess.expiresAt, now)),
      )).limit(1);
      return grant;
    },
    async latestGrant(userId) {
      const [grant] = await db.dbRead.select().from(stagingAccess)
        .where(eq(stagingAccess.user_id, userId))
        .orderBy(desc(stagingAccess.createdAt))
        .limit(1);
      return grant;
    },
    async insertGrant(values) {
      const [row] = await db.dbWrite.insert(stagingAccess).values(values).returning();
      return row;
    },
    async updateGrant(id, values) {
      const [row] = await db.dbWrite.update(stagingAccess).set(values).where(eq(stagingAccess.id, id)).returning();
      return row;
    },
  };
}
