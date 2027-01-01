import type { DbPair } from '@osutourney/database';
import { editionEvents } from '@osutourney/database/community';
import { and, asc, eq, gte, inArray, isNotNull, or } from 'drizzle-orm';
import type { EventStore } from '../stores.js';

export function eventStore(db: DbPair): EventStore {
  const first = async <T>(rows: Promise<T[]>) => (await rows)[0];
  return {
    get: (id) => first(db.dbWrite.select().from(editionEvents).where(eq(editionEvents.id, id)).limit(1)),
    ofEdition: (editionId) => db.dbRead.select().from(editionEvents)
      .where(eq(editionEvents.edition_id, editionId)).orderBy(asc(editionEvents.startsAt)),
    byIds: (ids) => (ids.length
      ? db.dbWrite.select().from(editionEvents).where(inArray(editionEvents.id, ids))
      : Promise.resolve([])),
    startingSince: (since) => db.dbWrite.select().from(editionEvents).where(gte(editionEvents.startsAt, since)),
    forCalendar: (since) => db.dbWrite.select().from(editionEvents).where(and(
      gte(editionEvents.startsAt, since),
      or(eq(editionEvents.published, true), isNotNull(editionEvents.discordEventId)),
    )),
    async create(values) {
      const [row] = await db.dbWrite.insert(editionEvents).values(values).returning();
      return row!;
    },
    update: (id, values) => first(db.dbWrite.update(editionEvents).set(values).where(eq(editionEvents.id, id)).returning()),
    async remove(id) {
      await db.dbWrite.delete(editionEvents).where(eq(editionEvents.id, id));
    },
  };
}
