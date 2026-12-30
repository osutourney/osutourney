import type { DbPair } from '@osutourney/database';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { and, asc, eq, isNull, lt, sql } from 'drizzle-orm';
import type { RatingStore } from '../stores.js';

export function ratingStore(db: DbPair): RatingStore {
  return {
    unrated: (before, limit) => db.dbRead.select({
      id: beatmaps.id,
      osuBeatmapId: beatmaps.osuBeatmapId,
      slot: beatmaps.slot,
      mods: beatmaps.mods,
      edition_id: mappools.edition_id,
    }).from(beatmaps)
      .innerJoin(mappools, eq(mappools.id, beatmaps.mappool_id))
      .where(and(isNull(beatmaps.starRatingMods), lt(beatmaps.updatedAt, before)))
      .orderBy(asc(beatmaps.updatedAt))
      .limit(limit),
    async save(map, stars, mode) {
      const [updated] = await db.dbWrite.update(beatmaps)
        .set({
          ...stars,
          ...(mode ? { metadata: sql`${beatmaps.metadata} || ${JSON.stringify({ mode })}::jsonb` } : {}),
          updatedAt: new Date(),
        })
        .where(and(
          eq(beatmaps.id, map.id),
          eq(beatmaps.osuBeatmapId, map.osuBeatmapId),
          eq(beatmaps.slot, map.slot),
          isNull(beatmaps.starRatingMods),
        ))
        .returning({ id: beatmaps.id });
      return updated !== undefined;
    },
  };
}
