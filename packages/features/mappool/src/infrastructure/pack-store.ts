import type { DbPair } from '@osutourney/database';
import { beatmaps, mappackFiles, mappools, mappoolPackFiles } from '@osutourney/database/mappool';
import { and, eq, lt, notExists } from 'drizzle-orm';
import type { PackRows } from '../stores.js';
import { setMappackState } from './writes.js';

export function packStore(db: DbPair): PackRows {
  return {
    async poolOsuIds(mappoolId) {
      const rows = await db.dbRead.select({ osuBeatmapId: beatmaps.osuBeatmapId })
        .from(beatmaps).where(eq(beatmaps.mappool_id, mappoolId)).orderBy(beatmaps.id);
      return rows.map((row) => row.osuBeatmapId);
    },
    async claim(beatmapsetId, version) {
      const [file] = await db.dbWrite.update(mappackFiles).set({ usedAt: new Date() })
        .where(and(eq(mappackFiles.beatmapsetId, beatmapsetId), eq(mappackFiles.version, version))).returning();
      return file;
    },
    async claimSame(beatmapsetId, sha256, version) {
      const [file] = await db.dbWrite.update(mappackFiles).set({ version, usedAt: new Date() })
        .where(and(eq(mappackFiles.beatmapsetId, beatmapsetId), eq(mappackFiles.sha256, sha256))).returning();
      return file;
    },
    async insertFile(values) {
      const [saved] = await db.dbWrite.insert(mappackFiles).values(values).onConflictDoNothing().returning();
      return saved;
    },
    async replacePackFiles(mappoolId, fileIds) {
      await db.dbWrite.transaction(async (tx) => {
        await tx.delete(mappoolPackFiles).where(eq(mappoolPackFiles.mappool_id, mappoolId));
        await tx.insert(mappoolPackFiles).values(fileIds.map((file_id) => ({ mappool_id: mappoolId, file_id })));
      });
    },
    packedPools: () => db.dbRead.selectDistinct({
      id: mappools.id, edition_id: mappools.edition_id, mappackStatus: mappools.mappackStatus,
    }).from(mappoolPackFiles).innerJoin(mappools, eq(mappools.id, mappoolPackFiles.mappool_id)),
    async dropPackFiles(mappoolId) {
      await db.dbWrite.delete(mappoolPackFiles).where(eq(mappoolPackFiles.mappool_id, mappoolId));
    },
    async setMappackState(mappoolId, patch) {
      await setMappackState(db.dbWrite, mappoolId, patch);
    },
    // One statement: a build that claims a file at the same time either keeps it or downloads anew.
    deleteUnused: (before) => db.dbWrite.delete(mappackFiles).where(and(
      lt(mappackFiles.usedAt, before),
      notExists(db.dbWrite.select().from(mappoolPackFiles).where(eq(mappoolPackFiles.file_id, mappackFiles.id))),
    )).returning(),
    async restoreFile(file) {
      await db.dbWrite.insert(mappackFiles).values(file).onConflictDoNothing();
    },
  };
}
