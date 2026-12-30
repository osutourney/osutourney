import type { Database } from '@osutourney/database';
import { compositionTemplates, editions, eligibilityPolicies, phases } from '@osutourney/database/edition';
import { and, desc, eq, inArray } from 'drizzle-orm';

export async function editionResourceParent(
  db: Database,
  kind: 'phase' | 'eligibilityPolicy' | 'compositionTemplate',
  id: number,
) {
  switch (kind) {
    case 'phase': {
      const [row] = await db.select({ editionId: phases.edition_id }).from(phases).where(eq(phases.id, id)).limit(1);
      return row;
    }
    case 'eligibilityPolicy': {
      const [row] = await db.select({ editionId: eligibilityPolicies.edition_id }).from(eligibilityPolicies).where(eq(eligibilityPolicies.id, id)).limit(1);
      return row;
    }
    case 'compositionTemplate': {
      const [row] = await db.select({ editionId: compositionTemplates.edition_id }).from(compositionTemplates).where(eq(compositionTemplates.id, id)).limit(1);
      return row;
    }
  }
}

/** The newest edition of these tournaments, optionally only among some editions. */
export async function findLatestEditionId(db: Database, tournamentIds: number[], among?: number[]): Promise<number | null> {
  if (!tournamentIds.length || among?.length === 0) return null;
  const [row] = await db.select({ id: editions.id }).from(editions)
    .where(and(inArray(editions.tournament_id, tournamentIds), among ? inArray(editions.id, among) : undefined))
    .orderBy(desc(editions.index)).limit(1);
  return row?.id ?? null;
}
