import { users, type Database } from '@osutourney/database';
import { eq } from 'drizzle-orm';

export async function readUser(db: Database, userId: number) {
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return row;
}

export async function findUserIdByDiscordId(db: Database, discordId: string): Promise<number | null> {
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.discordId, discordId)).limit(1);
  return row?.id ?? null;
}
