import { type Database, patchJson } from '@osutourney/database';
import { users } from '@osutourney/database/identity';
import { eq, type SQL } from 'drizzle-orm';

/** The only writes to these tables from outside this module. Each takes a database or a transaction;
 * callers chain `.returning()` when they need the rows. */
export function updateUser(db: Pick<Database, 'update'>, id: number, values: { [Key in keyof typeof users.$inferInsert]?: (typeof users.$inferInsert)[Key] | SQL }) {
  return db.update(users).set({ updatedAt: new Date(), ...values }).where(eq(users.id, id));
}

/** Changes columns of a user and merges these keys into the profile, which holds rotating tokens. */
export function patchUserProfile(
  db: Pick<Database, 'update'>, userId: number, profile: Record<string, unknown>,
  values: Partial<typeof users.$inferInsert> = {},
) {
  return updateUser(db, userId, { ...values, profile: patchJson(users.profile, profile) });
}
