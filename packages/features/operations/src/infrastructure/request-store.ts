import type { DbPair } from '@osutourney/database';
import { platformRequests } from '@osutourney/database/operations';
import { and, desc, eq } from 'drizzle-orm';
import type { RequestStore } from '../stores.js';

export function requestStore(db: DbPair): RequestStore {
  return {
    requests: () => db.dbRead.select().from(platformRequests).orderBy(desc(platformRequests.createdAt)),
    async request(id) {
      const [row] = await db.dbRead.select().from(platformRequests).where(eq(platformRequests.id, id)).limit(1);
      return row;
    },
    async insertRequest(values) {
      const [row] = await db.dbWrite.insert(platformRequests).values(values).returning();
      return row;
    },
    async updateRequest(id, patch) {
      const [row] = await db.dbWrite.update(platformRequests).set(patch)
        .where(eq(platformRequests.id, id)).returning();
      return row;
    },
    deleteRequest: (id) => db.dbWrite.delete(platformRequests).where(eq(platformRequests.id, id)).returning(),
    async decidePending(id, patch) {
      const [row] = await db.dbWrite.update(platformRequests).set(patch)
        .where(and(eq(platformRequests.id, id), eq(platformRequests.status, 'pending'))).returning();
      return row;
    },
  };
}
