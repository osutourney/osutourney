import type { Database } from '@osutourney/database';
import { editionPlacements } from '@osutourney/database/ladder';
import { and, eq } from 'drizzle-orm';
import { updatePlacement } from './writes.js';

export async function readTeamPlacement(db: Database, editionId: number, teamId: number) {
  const [row] = await db.select({ id: editionPlacements.id, division_id: editionPlacements.division_id })
    .from(editionPlacements)
    .where(and(eq(editionPlacements.edition_id, editionId), eq(editionPlacements.team_id, teamId)))
    .limit(1);
  return row;
}

export async function movePlacement(
  db: Database, placementId: number, divisionId: number, metadata?: Record<string, unknown>,
) {
  const [current] = await db.select().from(editionPlacements).where(eq(editionPlacements.id, placementId)).limit(1);
  if (!current) throw new Error('Placement not found');
  const [row] = await updatePlacement(db, placementId, {
    division_id: divisionId,
    metadata: { ...(current.metadata as Record<string, unknown> ?? {}), ...metadata },
  }).returning();
  return row;
}
