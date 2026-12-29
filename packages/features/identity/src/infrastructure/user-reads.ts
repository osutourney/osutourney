import { users, type Database } from '@osutourney/database';
import { eq } from 'drizzle-orm';

export async function readUser(db: Database, userId: number) {
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return row;
}
