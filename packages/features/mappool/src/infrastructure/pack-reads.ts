import type { Database } from '@osutourney/database';
import { mappackFiles, mappools, mappoolPackFiles } from '@osutourney/database/mappool';
import { eq, sql } from 'drizzle-orm';

export function listPackFiles(db: Database, mappool_id: number) {
  return db.select({ path: mappackFiles.path, fileName: mappackFiles.fileName })
    .from(mappoolPackFiles)
    .innerJoin(mappackFiles, eq(mappackFiles.id, mappoolPackFiles.file_id))
    .where(eq(mappoolPackFiles.mappool_id, mappool_id))
    .orderBy(sql`${mappackFiles.fileName}`);
}

export async function readPackPool(db: Database, mappool_id: number) {
  const [pool] = await db.select({
    name: mappools.name, edition_id: mappools.edition_id, published: mappools.published,
  }).from(mappools).where(eq(mappools.id, mappool_id)).limit(1);
  return pool;
}
