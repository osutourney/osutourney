import { tournaments, type Database } from '@osutourney/database';
import { eq } from 'drizzle-orm';

/** The only writes to these tables from outside this module. Each takes a database or a transaction;
 * callers chain `.returning()` when they need the rows. */
export function insertTournament(db: Pick<Database, 'insert'>, tournament: typeof tournaments.$inferInsert) {
  return db.insert(tournaments).values(tournament);
}

export function updateTournamentRow(db: Pick<Database, 'update'>, id: number, values: Partial<typeof tournaments.$inferInsert>) {
  return db.update(tournaments).set({ updatedAt: new Date(), ...values }).where(eq(tournaments.id, id));
}

/** Platform staff only. Returns false when there is no such tournament. */
export async function setTournamentVerified(db: Pick<Database, 'update'>, id: number, verified: boolean) {
  const rows = await updateTournamentRow(db, id, { verifiedAt: verified ? new Date() : null })
    .returning({ id: tournaments.id });
  return rows.length > 0;
}
