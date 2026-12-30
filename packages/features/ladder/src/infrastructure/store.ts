import type { DbPair } from '@osutourney/database';
import { editionPlacements } from '@osutourney/database/ladder';
import { and, asc, eq } from 'drizzle-orm';
import type { LadderStore } from '../stores.js';

/** The ladder tables over a database. */
export function createLadderStore(db: DbPair): LadderStore {
  return {
    async savePlacement(input) {
      const [placement] = await db.dbWrite.insert(editionPlacements).values(input)
        .onConflictDoUpdate({
          target: [editionPlacements.edition_id, editionPlacements.team_id],
          set: {
            division_id: input.division_id,
            position: input.position,
            points: input.points,
            metadata: input.metadata ?? {},
            updatedAt: new Date(),
          },
        }).returning();
      return placement;
    },
    placementsOfDivision: (editionId, divisionId) => db.dbRead.select().from(editionPlacements)
      .where(and(eq(editionPlacements.edition_id, editionId), eq(editionPlacements.division_id, divisionId)))
      .orderBy(asc(editionPlacements.createdAt)),
    placementsOfEdition: (editionId) => db.dbRead.select().from(editionPlacements)
      .where(eq(editionPlacements.edition_id, editionId)),
  };
}
