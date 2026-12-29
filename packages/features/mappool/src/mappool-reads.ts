import { mappools, type Database } from '@osutourney/database';
import { eq } from 'drizzle-orm';

export async function readMappool(db: Database, mappoolId: number) {
  const [row] = await db.select().from(mappools).where(eq(mappools.id, mappoolId)).limit(1);
  return row;
}
