import { and, eq, sql } from 'drizzle-orm';
import { beatmaps, type Database } from '@osutourney/database';

export type ResolvedMappoolPick = {
  beatmap_uuid: number;
  osuBeatmapId: number;
  slot: string;
  mods: string[];
};

/**
 * Resolve captain pick/ban token: slot label (NM1) or numeric osu beatmap id.
 */
export async function resolveMappoolPick(
  db: Database,
  mappoolId: number,
  slotOrBeatmap: string,
): Promise<ResolvedMappoolPick> {
  const token = slotOrBeatmap.trim();
  if (!token) throw new Error('unknown_slot');

  const asNumber = Number(token);
  if (Number.isFinite(asNumber) && /^\d+$/.test(token)) {
    const [row] = await db.select().from(beatmaps)
      .where(and(eq(beatmaps.mappool_id, mappoolId), eq(beatmaps.osuBeatmapId, asNumber)))
      .limit(1);
    if (row) {
      return {
        beatmap_uuid: row.id,
        osuBeatmapId: row.osuBeatmapId,
        slot: row.slot,
        mods: Array.isArray(row.mods) ? row.mods.map(String) : [],
      };
    }
  }

  const [bySlot] = await db.select().from(beatmaps)
    .where(and(
      eq(beatmaps.mappool_id, mappoolId),
      sql`lower(${beatmaps.slot}) = ${token.toLowerCase()}`,
    ))
    .limit(1);
  if (!bySlot) throw new Error('unknown_slot');
  return {
    beatmap_uuid: bySlot.id,
    osuBeatmapId: bySlot.osuBeatmapId,
    slot: bySlot.slot,
    mods: Array.isArray(bySlot.mods) ? bySlot.mods.map(String) : [],
  };
}

/** In-memory resolver for tests */
export function createMemoryMappoolResolver(
  rows: Array<{ mappool_id: number; slot: string; osuBeatmapId: number; mods?: string[]; id?: number }>,
): (mappoolId: number, slotOrBeatmap: string) => Promise<ResolvedMappoolPick> {
  return async (mappoolId, slotOrBeatmap) => {
    const token = slotOrBeatmap.trim().toLowerCase();
    const hit = rows.find((row) => {
      if (row.mappool_id !== mappoolId) return false;
      if (row.slot.toLowerCase() === token) return true;
      if (String(row.osuBeatmapId) === token) return true;
      return false;
    });
    if (!hit) throw new Error('unknown_slot');
    return {
      beatmap_uuid: hit.id ?? hit.osuBeatmapId,
      osuBeatmapId: hit.osuBeatmapId,
      slot: hit.slot,
      mods: hit.mods ?? [],
    };
  };
}
