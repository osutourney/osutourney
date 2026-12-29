import { beatmaps, mappools, type Database } from '@osutourney/database';
import { asc, eq } from 'drizzle-orm';

export async function readMappool(db: Database, mappoolId: number) {
  const [row] = await db.select().from(mappools).where(eq(mappools.id, mappoolId)).limit(1);
  return row;
}

/** The maps of a pool in pool order: qualifiers are played in it. */
export function listPoolBeatmaps(db: Database, mappoolId: number) {
  return db.select().from(beatmaps).where(eq(beatmaps.mappool_id, mappoolId)).orderBy(asc(beatmaps.index));
}
