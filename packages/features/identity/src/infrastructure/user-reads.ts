import type { Database } from '@osutourney/database';
import { users } from '@osutourney/database/identity';
import { eq, ilike, inArray, sql, asc } from 'drizzle-orm';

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

export function listUsers(db: Database, ids: number[]) {
  if (!ids.length) return Promise.resolve([]);
  return db.select().from(users).where(inArray(users.id, ids));
}

function signInMatch(by: 'osuId' | 'username' | 'osuUsername', value: string) {
  if (by === 'osuId') return eq(users.osuId, value);
  if (by === 'username') return sql`lower(${users.username}) = lower(${value})`;
  return sql`lower(${users.profile}->'osuIdentity'->>'username') = lower(${value})`;
}

/** Sign-in names are matched whatever their case. */
export async function findUser(db: Database, by: 'osuId' | 'username' | 'osuUsername', value: string) {
  const [row] = await db.select({ id: users.id, discordId: users.discordId }).from(users).where(signInMatch(by, value)).limit(1);
  return row;
}

export async function findUserIdsByName(db: Database, needle: string): Promise<number[]> {
  const rows = await db.select({ id: users.id }).from(users).where(ilike(users.username, `%${needle}%`));
  return rows.map((row) => row.id);
}

/** In the order people are listed by. */
export function listUsersByName(db: Database, ids: number[]) {
  if (!ids.length) return Promise.resolve([]);
  return db.select().from(users).where(inArray(users.id, ids)).orderBy(asc(users.username));
}

export async function readUserByDiscordId(db: Database, discordId: string) {
  const [row] = await db.select().from(users).where(eq(users.discordId, discordId)).limit(1);
  return row;
}
