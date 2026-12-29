import { users, type Database } from '@osutourney/database';
import { eq, type SQL } from 'drizzle-orm';

/** The only writes to these tables from outside this module. Each takes a database or a transaction;
 * callers chain `.returning()` when they need the rows. */
export function updateUser(db: Pick<Database, 'update'>, id: number, values: { [Key in keyof typeof users.$inferInsert]?: (typeof users.$inferInsert)[Key] | SQL }) {
  return db.update(users).set({ updatedAt: new Date(), ...values }).where(eq(users.id, id));
}
