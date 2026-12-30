import type { Database } from '@osutourney/database';
import type { users } from '@osutourney/database/identity';

/** The accounts behind roster rows; identity answers. */
export type People = (db: Database, userIds: number[]) => Promise<Array<typeof users.$inferSelect>>;

export async function byUserId(db: Database, people: People, userIds: number[]) {
  const ids = [...new Set(userIds)];
  return new Map((ids.length ? await people(db, ids) : []).map((user) => [user.id, user]));
}

/** Rows that belong to an account, with what `pick` takes from it. Rows without one are dropped. */
export async function withAccount<T extends { user_id: number }, U>(
  db: Database, people: People, rows: T[], pick: (user: typeof users.$inferSelect) => U,
): Promise<Array<T & U>> {
  const accounts = await byUserId(db, people, rows.map((row) => row.user_id));
  return rows.flatMap((row) => {
    const user = accounts.get(row.user_id);
    return user ? [{ ...row, ...pick(user) }] : [];
  });
}
