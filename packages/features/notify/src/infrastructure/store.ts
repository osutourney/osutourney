import type { DbPair } from '@osutourney/database';
import { notifications } from '@osutourney/database/notify';
import { createJobRun, updateJobRun } from '@osutourney/jobs';
import { desc, eq } from 'drizzle-orm';
import type { NotificationStore } from '../stores.js';

/** The notification rows over a database. */
export function createNotificationStore(db: DbPair): NotificationStore {
  return {
    async insert(values) {
      const [notification] = await db.dbWrite.insert(notifications).values(values).returning();
      return notification;
    },
    async notification(id) {
      const [notification] = await db.dbRead.select().from(notifications)
        .where(eq(notifications.id, id)).limit(1);
      return notification;
    },
    notifications: () => db.dbRead.select().from(notifications).orderBy(desc(notifications.createdAt)),
    async update(id, patch) {
      await db.dbWrite.update(notifications).set(patch).where(eq(notifications.id, id));
    },
    async createRun(values) {
      const [run] = await createJobRun(db.dbWrite, values);
      return run;
    },
    async updateRun(id, patch) {
      await updateJobRun(db.dbWrite, id, patch);
    },
  };
}
