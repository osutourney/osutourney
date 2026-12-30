import type { DbPair } from '@osutourney/database';
import { userAvailabilities } from '@osutourney/database/product';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { AvailabilityStore } from '../stores.js';

export function availabilityStore(db: DbPair): AvailabilityStore {
  return {
    async availability(id) {
      const [row] = await db.dbRead.select().from(userAvailabilities)
        .where(eq(userAvailabilities.id, id)).limit(1);
      return row;
    },
    of: async (userId, editionId) => db.dbRead.select().from(userAvailabilities).where(editionId == null
      ? and(eq(userAvailabilities.user_id, userId), isNull(userAvailabilities.edition_id))
      : and(eq(userAvailabilities.edition_id, editionId), eq(userAvailabilities.user_id, userId)))
      .orderBy(asc(userAvailabilities.startsAt)),
    allOf: async (userId) => db.dbRead.select().from(userAvailabilities)
      .where(eq(userAvailabilities.user_id, userId))
      .orderBy(asc(userAvailabilities.startsAt)),
    async insert(values) {
      const [created] = await db.dbWrite.insert(userAvailabilities).values(values).returning();
      return created;
    },
    async update(id, values) {
      const [updated] = await db.dbWrite.update(userAvailabilities).set(values)
        .where(eq(userAvailabilities.id, id)).returning();
      return updated;
    },
  };
}
