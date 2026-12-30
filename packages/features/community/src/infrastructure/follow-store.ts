import type { FollowTarget } from '@osutourney/contracts/community';
import type { DbPair } from '@osutourney/database';
import { followStates, follows } from '@osutourney/database/community';
import { and, asc, eq } from 'drizzle-orm';
import type { FollowStore } from '../stores.js';

export function followStore(db: DbPair): FollowStore {
  return {
    async targetsOf(userId) {
      const rows = await db.dbRead.select({ type: follows.targetType, id: follows.target_id }).from(follows)
        .where(eq(follows.user_id, userId)).orderBy(asc(follows.id));
      return rows as FollowTarget[];
    },
    async addFollow(userId, target) {
      const added = await db.dbWrite.insert(follows)
        .values({ user_id: userId, targetType: target.type, target_id: target.id })
        .onConflictDoNothing().returning({ id: follows.id });
      return added.length > 0;
    },
    async removeFollow(userId, target) {
      await db.dbWrite.delete(follows).where(and(
        eq(follows.user_id, userId), eq(follows.targetType, target.type), eq(follows.target_id, target.id),
      ));
    },
    allFollows: () => db.dbWrite.select().from(follows),
    allStates: () => db.dbWrite.select().from(followStates),
    async saveState(userId, itemKey, values) {
      await db.dbWrite.insert(followStates).values({ user_id: userId, itemKey, ...values })
        .onConflictDoUpdate({ target: [followStates.user_id, followStates.itemKey], set: values });
    },
    async deleteState(id) {
      await db.dbWrite.delete(followStates).where(eq(followStates.id, id));
    },
  };
}
