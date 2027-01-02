import { beatmapCardCover } from "@osutourney/rules/referee-helpers"
import { sortBySlot } from "@osutourney/ui"
import { asRecord, asRecordArray } from "@/lib/format-record"

export type PoolMap = {
  key: string
  osuBeatmapId: number
  slot: string
  title: string
  artist: string
  difficulty: string
  cover?: string | null
  gamemode?: unknown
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
      artist: String(row.artist ?? ""),
      difficulty: String(row.difficulty ?? ""),
      cover: beatmapCardCover(row),
      gamemode: row.gamemode,
    }))
    .filter((row) => row.osuBeatmapId > 0)
  return sortBySlot(mapped, (row) => row.slot)
}
