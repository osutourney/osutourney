import { beatmaps, mappools, type Database } from '@osutourney/database';
import { and, eq, inArray } from 'drizzle-orm';

export async function mappoolResourceParent(db: Database, kind: 'mappool' | 'beatmap', id: number) {
  if (kind === 'mappool') {
    const [row] = await db.select({ editionId: mappools.edition_id }).from(mappools).where(eq(mappools.id, id)).limit(1);
    return row;
  }
  const [row] = await db.select({ editionId: mappools.edition_id })
    .from(beatmaps).innerJoin(mappools, eq(beatmaps.mappool_id, mappools.id))
    .where(eq(beatmaps.id, id)).limit(1);
  return row;
}

export async function readPoolPlace(db: Database, mappoolId: number) {
  const [row] = await db.select({ edition_id: mappools.edition_id, published: mappools.published }).from(mappools)
    .where(eq(mappools.id, mappoolId)).limit(1);
  return row;
}

export function listPublishedPools(db: Database, editionIds: number[]) {
  if (!editionIds.length) return Promise.resolve([]);
  return db.select({ id: mappools.id, name: mappools.name, edition_id: mappools.edition_id }).from(mappools)
    .where(and(inArray(mappools.edition_id, editionIds), eq(mappools.published, true)));
}

/** Where an image URL can be written. */
export const mappoolImageColumns = [
  [mappools, [mappools.rules]],
] satisfies Array<[unknown, unknown[]]>;

export async function readMappool(db: Database, mappoolId: number) {
  const [row] = await db.select().from(mappools).where(eq(mappools.id, mappoolId)).limit(1);
  return row;
}
