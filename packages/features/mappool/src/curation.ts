/**
 * Which maps make a pool: one per slot, and what was already played is never lost.
 */
import type { SlotTakeoverDto } from '@osutourney/contracts';
import { beatmaps, bracketNodes, matches, matchScores, type Database } from '@osutourney/database';
import { DomainError } from '@osutourney/domain-kit';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';

export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Beatmap = typeof beatmaps.$inferSelect;

/** Changes to a pool are made one at a time, so two poolers cannot fill the same slot. */
export function withPoolLock<T>(db: Database, mappoolId: number, work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('mappool'), ${mappoolId}::int)`);
    return work(tx);
  });
}

/** A draft that banned or picked it, or a score on it: part of the history of a match. */
export async function wasPlayed(db: Pick<Database, 'select'>, beatmapId: number): Promise<boolean> {
  const [score] = await db.select({ id: matchScores.match_id }).from(matchScores)
    .where(eq(matchScores.beatmap_id, beatmapId)).limit(1);
  if (score) return true;
  const named = sql`'$.**.beatmap_id ? (@ == $id || @ == $text)'::jsonpath`;
  const vars = sql`jsonb_build_object('id', ${beatmapId}::bigint, 'text', ${String(beatmapId)}::text)`;
  const [drafted] = await db.select({ id: matches.id }).from(matches)
    .where(sql`jsonb_path_exists(${matches.result}, ${named}, ${vars})`).limit(1);
  if (drafted) return true;
  const [series] = await db.select({ id: bracketNodes.id }).from(bracketNodes)
    .where(sql`jsonb_path_exists(${bracketNodes.state}, ${named}, ${vars})`).limit(1);
  return series != null;
}

/** Takes a map out of the pool: deleted, or retired with its history when it was played. */
export async function removeFromPool(tx: Tx, map: Beatmap, reason: string | undefined): Promise<'deleted' | 'retired'> {
  if (!await wasPlayed(tx, map.id)) {
    await tx.delete(beatmaps).where(eq(beatmaps.id, map.id));
    return 'deleted';
  }
  if (!reason) {
    throw DomainError.conflict(
      `${mapName(map)} was already played: give a reason to take it out; its results are kept`,
      'BEATMAP_PLAYED',
    );
  }
  await tx.update(beatmaps).set({
    mappool_id: null, retired_from_mappool_id: map.mappool_id,
    retiredAt: new Date(), retiredReason: reason, updatedAt: new Date(),
  }).where(eq(beatmaps.id, map.id));
  return 'retired';
}

/**
 * Frees a slot for a new map. Returns the place the previous one had, or undefined when the slot
 * was empty.
 */
export async function takeSlot(
  tx: Tx, mappoolId: number, slot: string, takeover: SlotTakeoverDto, exceptId?: number,
): Promise<number | undefined> {
  const [occupant] = await tx.select().from(beatmaps).where(and(
    eq(beatmaps.mappool_id, mappoolId),
    sql`upper(${beatmaps.slot}) = ${slot.toUpperCase()}`,
    exceptId === undefined ? undefined : ne(beatmaps.id, exceptId),
    isNull(beatmaps.retiredAt),
  )).limit(1);
  if (!occupant) return undefined;
  if (!takeover.replace) {
    throw DomainError.conflict(`${slot} already has ${mapName(occupant)}: confirm to replace it`, 'SLOT_TAKEN');
  }
  await removeFromPool(tx, occupant, takeover.reason);
  return occupant.index;
}

/** Last place of the pool plus one. */
export async function nextIndex(tx: Tx, mappoolId: number): Promise<number> {
  const [row] = await tx.select({ max: sql<number>`coalesce(max(${beatmaps.index}), -1)`.mapWith(Number) })
    .from(beatmaps).where(eq(beatmaps.mappool_id, mappoolId));
  return (row?.max ?? -1) + 1;
}

function mapName(map: { title: string | null; osuBeatmapId: number }): string {
  return map.title ?? `beatmap ${map.osuBeatmapId}`;
}
