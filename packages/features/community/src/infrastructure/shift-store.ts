import type { DbPair } from '@osutourney/database';
import { staffShifts } from '@osutourney/database/community';
import { and, eq, inArray } from 'drizzle-orm';
import type { ShiftStore } from '../stores.js';

export function shiftStore(db: DbPair): ShiftStore {
  return {
    allShifts: () => db.dbWrite.select().from(staffShifts),
    async shift(id) {
      const [row] = await db.dbWrite.select().from(staffShifts).where(eq(staffShifts.id, id)).limit(1);
      return row;
    },
    async saveShift(key, values) {
      const set = { ...values, updatedAt: new Date() };
      await db.dbWrite.insert(staffShifts).values({ ...key, ...set })
        .onConflictDoUpdate({ target: [staffShifts.lobby_id, staffShifts.user_id, staffShifts.role], set });
    },
    async deleteShift(id) {
      await db.dbWrite.delete(staffShifts).where(eq(staffShifts.id, id));
    },
    async claimShift(id) {
      const [row] = await db.dbWrite.update(staffShifts).set({ state: 'covered', updatedAt: new Date() })
        .where(and(eq(staffShifts.id, id), inArray(staffShifts.state, ['open', 'posted']))).returning();
      return row;
    },
  };
}
