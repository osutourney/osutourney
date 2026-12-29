import { divisions, phases } from '@osutourney/database';
import { eq, or } from 'drizzle-orm';

/** Rounds of an edition: V1 through the division, legacy data through the phase. */
export function roundEditionScope(editionId: number) {
  return or(eq(divisions.edition_id, editionId), eq(phases.edition_id, editionId));
}
