import type { MappackStatePatch } from '@osutourney/contracts/mappool-rules';
import type { Database } from '@osutourney/database';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { eq, inArray } from 'drizzle-orm';

/** The only writes to these tables from outside this module. Each takes a database or a transaction;
 * callers chain `.returning()` when they need the rows. */
export function updateMappool(db: Pick<Database, 'update'>, id: number, values: Partial<typeof mappools.$inferInsert>) {
  return db.update(mappools).set({ updatedAt: new Date(), ...values }).where(eq(mappools.id, id));
}

/** Its own columns: saving the rules or the cover never undoes it. */
export function setMappackState(db: Pick<Database, 'update'>, id: number, patch: MappackStatePatch) {
  return db.update(mappools).set({ updatedAt: new Date(), ...patch }).where(eq(mappools.id, id));
}

/** Ratings belong to a game mode: cleared when it changes, for the worker to ask again. */
export function clearStarRatingsOfEdition(db: Pick<Database, 'update'> & Pick<Database, 'select'>, editionId: number) {
  return db.update(beatmaps).set({ starRatingMods: null }).where(inArray(
    beatmaps.mappool_id,
    db.select({ id: mappools.id }).from(mappools).where(eq(mappools.edition_id, editionId)),
  ));
}
