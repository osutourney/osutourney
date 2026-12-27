import { sortBySlot } from "@osutourney/ui"
import { asRecord, asRecordArray } from "@/lib/format-record"

export type PoolMap = {
  key: string
  osuBeatmapId: number
  slot: string
  title: string
  difficulty: string
}

/** Beatmaps of a mappool payload in slot order (NM → HD → HR → DT → … → FM → TB). */
export function readPoolMaps(pool: unknown): PoolMap[] {
  const rows = asRecordArray(asRecord(pool)?.beatmaps)
  const mapped = rows
    .map((row) => ({
      key: String(row.id),
      osuBeatmapId: Number(row.osuBeatmapId ?? row.osu_beatmap_id ?? 0),
      slot: String(row.slot ?? ""),
      title: String(row.title ?? ""),
      difficulty: String(row.difficulty ?? ""),
    }))
    .filter((row) => row.osuBeatmapId > 0)
  return sortBySlot(mapped, (row) => row.slot)
}
