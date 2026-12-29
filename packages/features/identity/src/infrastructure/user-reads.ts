import { users, type Database } from '@osutourney/database';
import { eq, inArray } from 'drizzle-orm';

export async function readUser(db: Database, userId: number) {
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return row;
}

export async function findUserIdByDiscordId(db: Database, discordId: string): Promise<number | null> {
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.discordId, discordId)).limit(1);
  return row?.id ?? null;
}

export async function listUserProfiles(db: Database, ids: number[]) {
  if (!ids.length) return [];
  return db.select({ id: users.id, name: users.username, avatarUrl: users.avatarUrl, countryCode: users.countryCode })
    .from(users).where(inArray(users.id, ids));
}
