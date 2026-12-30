import type { Database } from '@osutourney/database';
import type { CompetitionSources } from './sources.js';
import type { DraftLocks } from '../domain/match-draft.js';

const isTiebreakerSlot = (slot: string) => slot.toUpperCase().startsWith('TB');

/**
 * Pool rules for a draft: maps flagged unbannable/unprotectable and the tiebreaker (never
 * bannable or protectable). Ids are osu! beatmap ids, as draft entries use.
 */
export async function loadDraftLocks(
  db: Database, mappoolId: number | undefined, sources: CompetitionSources,
): Promise<DraftLocks | undefined> {
  if (mappoolId === undefined) return undefined;
  const rows = (await sources.poolBeatmaps(db, [mappoolId])).filter((row) => row.mappool_id === mappoolId);
  if (rows.length === 0) return undefined;
  const tiebreaker = rows.find((row) => isTiebreakerSlot(row.slot));
  const ids = (predicate: (row: (typeof rows)[number]) => boolean) =>
    rows.filter(predicate).map((row) => String(row.osuBeatmapId));
  return {
    unbannable: ids((row) => row.unbannable || isTiebreakerSlot(row.slot)),
    unprotectable: ids((row) => row.unprotectable || isTiebreakerSlot(row.slot)),
    tiebreaker: tiebreaker ? String(tiebreaker.osuBeatmapId) : undefined,
  };
}
