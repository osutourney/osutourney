import { beatmaps, mappools, type Database } from '@osutourney/database';
import { eq } from 'drizzle-orm';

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
