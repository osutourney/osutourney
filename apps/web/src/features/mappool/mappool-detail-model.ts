import { asRecord } from "@/lib/format-record"

export function packOf(pool: unknown) {
  const rules = asRecord(asRecord(pool)?.rules) ?? {}
  return {
    status: String(rules.mappackStatus ?? ""),
    error: String(rules.mappackError ?? ""),
    maps: String(rules.mappackMaps ?? ""),
  }
}

/** What the pool aims at, as saved in its rules. */
export function targetOf(pool: unknown) {
  const rules = asRecord(asRecord(pool)?.rules) ?? {}
  return {
    poolSize: Number(rules.poolSize) || undefined,
    starRating: Number(rules.targetStarRating) || undefined,
  }
}

/** The maps changed since the pack was built. */
export function isPackOutdated(pool: unknown) {
  const beatmaps = asRecord(pool)?.beatmaps
  if (!Array.isArray(beatmaps)) return false
  const ids = beatmaps.map((map) => Number(asRecord(map)?.osuBeatmapId))
  return mappackSignatureOf(ids) !== packOf(pool).maps
}

export const mappackSignatureOf = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b).join(",")
