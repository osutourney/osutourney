import type { MappackStatePatch } from '@osutourney/contracts/mappool-rules';
import { beatmaps, mappools, type Database } from '@osutourney/database';
import { eq, inArray, sql } from 'drizzle-orm';

/** The only writes to these tables from outside this module. Each takes a database or a transaction;
 * callers chain `.returning()` when they need the rows. */
export function updateMappool(db: Pick<Database, 'update'>, id: number, values: Partial<typeof mappools.$inferInsert>) {
  return db.update(mappools).set({ updatedAt: new Date(), ...values }).where(eq(mappools.id, id));
}

/** Writes only the named keys of `rules`, so it does not undo an edit made meanwhile. */
export function patchMappoolRules(db: Pick<Database, 'update'>, id: number, patch: MappackStatePatch) {
  return db.update(mappools).set({
    updatedAt: new Date(),
    rules: sql`coalesce(${mappools.rules}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb` as unknown as Record<string, unknown>,
  }).where(eq(mappools.id, id));
}

/** Ratings belong to a game mode: cleared when it changes, for the worker to ask again. */
export function clearStarRatingsOfEdition(db: Pick<Database, 'update'> & Pick<Database, 'select'>, editionId: number) {
  return db.update(beatmaps).set({ starRatingMods: null }).where(inArray(
    beatmaps.mappool_id,
    db.select({ id: mappools.id }).from(mappools).where(eq(mappools.edition_id, editionId)),
  ));
}
