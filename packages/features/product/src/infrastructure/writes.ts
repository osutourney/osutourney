import type { Database } from '@osutourney/database';
import { teamWorkspaces } from '@osutourney/database/product';
import { eq } from 'drizzle-orm';

/** The only writes to these tables from outside this module. Each takes a database or a transaction;
 * callers chain `.returning()` when they need the rows. */
export function updateWorkspace(db: Pick<Database, 'update'>, id: number, values: Partial<typeof teamWorkspaces.$inferInsert>) {
  return db.update(teamWorkspaces).set({ updatedAt: new Date(), ...values }).where(eq(teamWorkspaces.id, id));
}
