import { divisions, phases, type Database } from '@osutourney/database';
import { eq, or, sql } from 'drizzle-orm';

/** Edition id for a round (V1 division first, legacy phase as fallback). */
export const roundEditionIdSql = sql<number>`coalesce(${divisions.edition_id}, ${phases.edition_id})`;

export function roundEditionScope(editionId: number) {
  return or(eq(divisions.edition_id, editionId), eq(phases.edition_id, editionId));
}

export async function resolveBracketEditionId(
  db: Database,
  bracket: { phase_id?: number | null; division_id?: number | null },
): Promise<number | null> {
  if (bracket.division_id != null) {
    const [row] = await db.select({ edition_id: divisions.edition_id })
      .from(divisions)
      .where(eq(divisions.id, bracket.division_id))
      .limit(1);
    if (row?.edition_id != null) return row.edition_id;
  }
  if (bracket.phase_id != null) {
    const [row] = await db.select({ edition_id: phases.edition_id })
      .from(phases)
      .where(eq(phases.id, bracket.phase_id))
      .limit(1);
    return row?.edition_id ?? null;
  }
  return null;
}
