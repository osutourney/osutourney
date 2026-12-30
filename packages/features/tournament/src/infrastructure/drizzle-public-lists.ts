import { divisions, type Database } from '@osutourney/database';
import { and, asc, eq } from 'drizzle-orm';

/** Public lists with no rules of their own: the stored rows are the response. */

export function listTournamentDivisionsPublic(db: Database, editionId: number) {
  return db.select().from(divisions)
    .where(and(eq(divisions.edition_id, editionId), eq(divisions.active, true)))
    .orderBy(asc(divisions.name));
}
