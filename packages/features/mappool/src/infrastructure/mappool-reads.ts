import type { Database } from '@osutourney/database';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { asc, eq, inArray, or } from 'drizzle-orm';

export async function readMappool(db: Database, mappoolId: number) {
  const [row] = await db.select().from(mappools).where(eq(mappools.id, mappoolId)).limit(1);
  return row;
}

/** The maps of a pool in pool order: qualifiers are played in it. */
export function listPoolBeatmaps(db: Database, mappoolId: number) {
  return db.select().from(beatmaps).where(eq(beatmaps.mappool_id, mappoolId)).orderBy(asc(beatmaps.index));
}

export function listEditionPools(db: Database, editionId: number) {
  return db.select().from(mappools).where(eq(mappools.edition_id, editionId));
}

export function listPoolsOfRounds(db: Database, roundIds: number[]) {
  if (!roundIds.length) return Promise.resolve([]);
  return db.select().from(mappools).where(inArray(mappools.round_id, roundIds));
}

export function listPoolsByIds(db: Database, ids: number[]) {
  if (!ids.length) return Promise.resolve([]);
  return db.select().from(mappools).where(inArray(mappools.id, ids));
}

export function listBeatmapsByIds(db: Database, ids: number[]) {
  if (!ids.length) return Promise.resolve([]);
  return db.select().from(beatmaps).where(inArray(beatmaps.id, ids));
}

/** Maps of these pools, with the ones retired from them. */
export function listBeatmapsOfPools(db: Database, poolIds: number[]) {
  if (!poolIds.length) return Promise.resolve([]);
  return db.select().from(beatmaps)
    .where(or(inArray(beatmaps.mappool_id, poolIds), inArray(beatmaps.retired_from_mappool_id, poolIds)))
    .orderBy(asc(beatmaps.index), asc(beatmaps.id));
}

export function listBeatmapsByOsuIds(db: Database, osuIds: number[]) {
  if (!osuIds.length) return Promise.resolve([]);
  return db.select().from(beatmaps).where(inArray(beatmaps.osuBeatmapId, osuIds));
}
