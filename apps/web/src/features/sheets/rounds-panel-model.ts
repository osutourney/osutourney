import { sortBySlot } from '@osutourney/ui';
import { asRecord, asRecordArray } from '@/lib/format-record';
import { playedBeatmapStats } from '@osutourney/contracts/beatmap-stats';
import type { WinCondition } from '@/lib/score-visuals';
import './workspace-rounds-panel.css';

export type WorkspaceRound = {
  round_id: string
  name: string
  notes: string
}

export type MapDraft = {
  id: string
  title: string
  slot: string
  cover: string
  artist: string
  difficulty: string
  notes: string
  rankingMetric: WinCondition
  enableFreeMod: boolean
}

export function roundId(value: unknown): string {
  if (value == null || value === "") return ""
  return String(value)
}

export function slotGroup(slot: string): string {
  return slot.trim().replace(/\d+$/, "").toUpperCase()
}

export function readRounds(workspace: Record<string, unknown> | undefined): WorkspaceRound[] {
  const settings = asRecord(workspace?.settings) ?? {}
  return asRecordArray(settings.rounds)
    .map((row) => ({
      round_id: roundId(row.round_id ?? row.roundId ?? row.id),
      name: String(row.name ?? ""),
      notes: String(row.notes ?? ""),
    }))
    .filter((row) => row.round_id)
}

export function beatmapIdsForRound(
  workspace: Record<string, unknown> | undefined,
  id: string,
): string[] {
  if (!id) return []
  const settings = asRecord(workspace?.settings) ?? {}
  const map = asRecord(settings.roundBeatmaps) ?? {}
  const ids = map[id] ?? map[Number(id)]
  return Array.isArray(ids) ? ids.map(roundId).filter(Boolean) : []
}

/** Lightweight beatmap rows from workspace round details (for scores grid stubs). */
export function roundBeatmapSummaries(
  workspace: Record<string, unknown> | undefined,
  round_id: string,
): Array<{
  id: string
  title: string
  artist: string
  difficulty: string
  slot: string
  cover: string
  setId: string
  osuId: string
  songUrl: string
  bpm: string
  /** Seconds. */
  length: number | null
  mods: unknown
  rankingMetric: string
}> {
  const known = asRecord(workspace?.round_maps) ?? {}
  return beatmapIdsForRound(workspace, round_id).map((id) => {
    const details = beatmapDetails(workspace, round_id, id)
    const prep = asRecord(details.prep) ?? {}
    const map = asRecord(known[id]) ?? {}
    const metadata = asRecord(details.metadata) ?? {}
    const slot = String(details.slot ?? prep.slot ?? "")
    const played = playedBeatmapStats(
      { bpm: metadata.bpm ?? map.bpm, duration: metadata.duration ?? map.duration },
      slot,
      details.mods,
    )
    return {
      id,
      title: String(details.title ?? prep.title ?? id),
      artist: String(details.artist ?? prep.artist ?? ""),
      difficulty: String(details.difficulty ?? prep.difficulty ?? ""),
      slot,
      cover: String(details.cover ?? prep.cover ?? map.cover ?? ""),
      setId: String(details.beatmapSetId ?? map.beatmapSetId ?? ""),
      // Independent sheets have no mappool: their maps are known by the osu! id itself.
      osuId: String(map.osu_beatmap_id ?? (workspace?.edition_id == null ? id : "")),
      songUrl: String(metadata.songUrl ?? map.songUrl ?? ""),
      bpm: String(played.bpm ?? ""),
      length: played.duration || null,
      mods: details.mods,
      rankingMetric: String(details.rankingMetric ?? prep.rankingMetric ?? ""),
    }
  })
}

/** A map saved in an independent sheet, as the beatmap form reads one of a mappool. */
export function formBeatmap(workspace: Record<string, unknown> | undefined, round_id: string, id: string) {
  const details = beatmapDetails(workspace, round_id, id)
  return {
    id,
    osuBeatmapId: id,
    slot: details.slot,
    title: details.title,
    artist: details.artist,
    difficulty: details.difficulty,
    mapper: details.mapper,
    mods: details.mods,
    metadata: {
      ...asRecord(details.metadata),
      beatmapSetId: details.beatmapSetId,
      coverUrl: details.cover,
      rankingMetric: details.rankingMetric,
      enableFreeMod: details.enableFreeMod,
    },
  }
}

export function beatmapDetails(
  workspace: Record<string, unknown> | undefined,
  round_id: string,
  beatmap_id: string,
) {
  const settings = asRecord(workspace?.settings) ?? {}
  const byRound = asRecord(settings.roundBeatmapDetails) ?? {}
  const byBeatmap = asRecord(byRound[round_id] ?? byRound[Number(round_id)]) ?? {}
  const saved = asRecord(byBeatmap[beatmap_id] ?? byBeatmap[Number(beatmap_id)])
  if (saved) return saved
  // Sheets saved before numeric ids keep one list for all rounds, with the cover as `coverUrl`.
  const legacy = asRecord((asRecord(settings.beatmapDetails) ?? {})[beatmap_id])
  return legacy ? { ...legacy, cover: legacy.cover ?? legacy.coverUrl } : {}
}

export function readMappoolBeatmaps(pool: Record<string, unknown>) {
  const rows = asRecordArray(pool.beatmaps)
  const maps = rows.map((row) => {
    const meta = asRecord(row.metadata) ?? {}
    return {
      id: roundId(row.id ?? row.beatmap_id ?? row.osuBeatmapId),
      slot: String(row.slot ?? ""),
      title: String(row.title ?? ""),
      artist: String(row.artist ?? ""),
      difficulty: String(row.difficulty ?? row.version ?? ""),
      cover: String(row.coverUrl ?? row.cover_url ?? meta.coverUrl ?? meta.cover_url ?? ""),
      rankingMetric: String(meta.rankingMetric ?? meta.ranking_metric ?? ""),
      enableFreeMod: Boolean(meta.enableFreeMod ?? meta.enable_free_mod),
    }
  })
  return sortBySlot(maps, (map) => map.slot)
}

export function readMetric(value: unknown): WinCondition {
  const raw = String(value ?? "").toLowerCase()
  if (raw === "score" || raw === "score_v2" || raw === "accuracy" || raw === "combo") return raw
  return "score_v2"
}
