import { createJobRun, updateJobRun } from '@osutourney/jobs';
import type { Database, DbPair } from '@osutourney/database';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { and, asc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import type { JobStore, PoolStore, PoolTx } from '../stores.js';
import { listPoolBeatmaps, readMappool } from './mappool-reads.js';
import { setMappackState } from './writes.js';

/** Whether a map is part of the history of a match. Competition knows; the app connects it. */
export type PlayHistory = (db: Pick<Database, 'select'>, beatmapId: number) => Promise<boolean>;

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

function poolTx(tx: Tx, wasPlayed: PlayHistory): PoolTx {
  return {
    async occupant(mappoolId, slot, exceptId) {
      const [row] = await tx.select().from(beatmaps).where(and(
        eq(beatmaps.mappool_id, mappoolId),
        sql`upper(${beatmaps.slot}) = ${slot}`,
        exceptId === undefined ? undefined : ne(beatmaps.id, exceptId),
        isNull(beatmaps.retiredAt),
      )).limit(1);
      return row;
    },
    wasPlayed: (beatmapId) => wasPlayed(tx, beatmapId),
    async lastIndex(mappoolId) {
      const [row] = await tx.select({ max: sql<number>`coalesce(max(${beatmaps.index}), -1)`.mapWith(Number) })
        .from(beatmaps).where(eq(beatmaps.mappool_id, mappoolId));
      return row?.max ?? -1;
    },
    async insertBeatmap(values) {
      const [row] = await tx.insert(beatmaps).values(values).returning();
      return row;
    },
    async updateBeatmap(id, values) {
      const [row] = await tx.update(beatmaps).set(values).where(eq(beatmaps.id, id)).returning();
      return row;
    },
    async deleteBeatmap(id) {
      await tx.delete(beatmaps).where(eq(beatmaps.id, id));
    },
  };
}

export function poolStore(db: DbPair, wasPlayed: PlayHistory): PoolStore {
  return {
    pool: (id) => readMappool(db.dbRead, id),
    async editionOfPool(id) {
      const [row] = await db.dbRead.select({ edition_id: mappools.edition_id }).from(mappools)
        .where(eq(mappools.id, id)).limit(1);
      return row?.edition_id ?? null;
    },
    poolsOfEdition: (editionId, publishedOnly) => db.dbRead.select().from(mappools)
      .where(publishedOnly
        ? and(eq(mappools.edition_id, editionId), eq(mappools.published, true))
        : eq(mappools.edition_id, editionId))
      .orderBy(asc(mappools.createdAt)),
    async insertPool(values) {
      const [row] = await db.dbWrite.insert(mappools).values(values).returning();
      return row;
    },
    async updatePool(id, values) {
      const [row] = await db.dbWrite.update(mappools).set(values).where(eq(mappools.id, id)).returning();
      return row;
    },
    async deletePool(id) {
      const [row] = await db.dbWrite.delete(mappools).where(eq(mappools.id, id)).returning();
      return row;
    },
    async setMappackState(id, patch) {
      await setMappackState(db.dbWrite, id, patch);
    },
    async beatmap(id) {
      const [row] = await db.dbRead.select().from(beatmaps).where(eq(beatmaps.id, id)).limit(1);
      return row;
    },
    beatmapsOfPool: (mappoolId) => listPoolBeatmaps(db.dbRead, mappoolId),
    beatmapsOfPools: (mappoolIds) => db.dbRead.select().from(beatmaps)
      .where(inArray(beatmaps.mappool_id, mappoolIds))
      .orderBy(asc(beatmaps.index)),
    async beatmapIdsEverIn(mappoolId) {
      const rows = await db.dbWrite.select({ id: beatmaps.id }).from(beatmaps)
        .where(or(eq(beatmaps.mappool_id, mappoolId), eq(beatmaps.retired_from_mappool_id, mappoolId)));
      return rows.map((row) => row.id);
    },
    wasPlayed: (beatmapId) => wasPlayed(db.dbWrite, beatmapId),
    lock: (mappoolId, work) => db.dbWrite.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('mappool'), ${mappoolId}::int)`);
      return work(poolTx(tx, wasPlayed));
    }),
  };
}

export function jobStore(db: DbPair): JobStore {
  return {
    async create(values) {
      const [run] = await createJobRun(db.dbWrite, values);
      return run;
    },
    async update(id, values) {
      await updateJobRun(db.dbWrite, id, values);
    },
  };
}
