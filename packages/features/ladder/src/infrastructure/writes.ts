import type { Database } from '@osutourney/database';
import { editionPlacements } from '@osutourney/database/ladder';
import { eq } from 'drizzle-orm';

/** The only writes to these tables from outside this module. Each takes a database or a transaction;
 * callers chain `.returning()` when they need the rows. */
export function updatePlacement(db: Pick<Database, 'update'>, id: number, values: Partial<typeof editionPlacements.$inferInsert>) {
  return db.update(editionPlacements).set({ updatedAt: new Date(), ...values }).where(eq(editionPlacements.id, id));
}
