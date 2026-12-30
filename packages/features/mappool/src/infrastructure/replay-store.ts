import type { DbPair } from '@osutourney/database';
import { beatmapReplays, beatmaps, mappoolSuggestions } from '@osutourney/database/mappool';
import { and, desc, eq } from 'drizzle-orm';
import type { ReplayRows } from '../stores.js';

export function replayStore(db: DbPair): ReplayRows {
  const oneOf = (mappoolId: number, id: number) =>
    and(eq(beatmapReplays.id, id), eq(beatmapReplays.mappool_id, mappoolId));
  return {
    ofMap: (mappoolId, osuBeatmapId) => db.dbRead.select().from(beatmapReplays)
      .where(and(eq(beatmapReplays.mappool_id, mappoolId), eq(beatmapReplays.osuBeatmapId, osuBeatmapId)))
      .orderBy(desc(beatmapReplays.score), desc(beatmapReplays.id)),
    async find(mappoolId, id) {
      const [row] = await db.dbWrite.select().from(beatmapReplays).where(oneOf(mappoolId, id)).limit(1);
      return row;
    },
    async insert(values) {
      const [row] = await db.dbWrite.insert(beatmapReplays).values(values).onConflictDoNothing().returning();
      return row;
    },
    async delete(mappoolId, id) {
      const deleted = await db.dbWrite.delete(beatmapReplays).where(oneOf(mappoolId, id))
        .returning({ id: beatmapReplays.id });
      return deleted.length > 0;
    },
    async isSelected(mappoolId, osuBeatmapId) {
      const [row] = await db.dbRead.select({ id: beatmaps.id }).from(beatmaps)
        .where(and(eq(beatmaps.mappool_id, mappoolId), eq(beatmaps.osuBeatmapId, osuBeatmapId))).limit(1);
      return row !== undefined;
    },
    async isProposed(mappoolId, osuBeatmapId) {
      const [row] = await db.dbRead.select({ id: mappoolSuggestions.id }).from(mappoolSuggestions)
        .where(and(
          eq(mappoolSuggestions.mappool_id, mappoolId), eq(mappoolSuggestions.osuBeatmapId, osuBeatmapId),
        )).limit(1);
      return row !== undefined;
    },
  };
}
