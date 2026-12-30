import { playedBeatmapStats } from '@osutourney/contracts/beatmap-stats';
import { asRecord } from '@/lib/format-record';
import { formatBeatmapDuration } from '@/lib/osu-beatmap';
import { comparePlaysByWinCondition, scoreMetricValue, type WinCondition } from '@/lib/score-visuals';
import './workspace-scores-grid.css';

export type VotePref = "ban" | "protect" | "pick" | "none"

export type MarkType = "ban" | "protect" | "pick"

export type ScoreRow = Record<string, unknown> & {
  score?: number | null
  accuracy?: number | null
  combo?: number | null
}

export type SheetPlayer = { id: string; name: string; avatar: string | null }

export type RichBeatmap = {
  id: string
  title: string
  artist: string
  difficulty: string
  slot: string
  cover: string
  setId: string
  /** osu! beatmap id; `id` is ours when the map comes from a mappool. */
  osuId: string
  songUrl?: string
  bpm: string
  duration: string
  mods: unknown
  /** Per-slot ranking metric; empty inherits sheet/edition win condition. */
  rankingMetric?: WinCondition
}

export function str(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (value != null && value !== "") return String(value)
  }
  return ""
}

/** Mod group of a slot label: "HD2" -> "HD". */
export function slotGroup(slot: string): string {
  return slot.trim().replace(/\d+$/, "").toUpperCase()
}

/** Columns are users: imported rows also carry the roster id in `player_id`. */
export function playerId(row: Record<string, unknown>): string {
  return str(row, "user_id", "userId", "player_id", "playerId")
}

export function scoreNumber(value: unknown): number | null {
  if (value == null || value === "") return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function readRankingMetric(raw: unknown): WinCondition | undefined {
  const value = String(raw ?? "").toLowerCase()
  if (value === "score" || value === "score_v2" || value === "accuracy" || value === "combo") {
    return value
  }
  return undefined
}

/**
 * The id that votes, comfort and scores name a map by. Sheets saved before numeric ids keep it in
 * `id` and put the osu! number in `beatmap_id`.
 */
function mapKey(row: Record<string, unknown>) {
  const osuId = str(row, "osuBeatmapId", "osu_beatmap_id")
  const legacy = osuId !== "" && str(row, "beatmap_id", "beatmapId") === osuId && str(row, "id") !== ""
  return legacy ? str(row, "id") : str(row, "beatmap_id", "beatmapId", "id")
}

export function readBeatmap(row: Record<string, unknown>): RichBeatmap {
  const meta = asRecord(row.metadata) ?? {}
  const slot = str(row, "beatmapSlot", "slot", "index")
  const played = playedBeatmapStats(meta, slot, row.mods ?? meta.mods)
  return {
    id: mapKey(row),
    title: str(row, "title", "beatmapTitle") || str(meta, "title"),
    artist: str(row, "artist", "beatmapArtistName") || str(meta, "artist"),
    difficulty: str(row, "difficulty", "version") || str(meta, "difficulty", "version"),
    slot,
    cover: str(row, "coverUrl", "cover_url") || str(meta, "coverUrl", "cover_url"),
    setId: str(row, "beatmapSetId", "beatmap_set_id", "osu_beatmapset_id") || str(meta, "beatmapSetId"),
    osuId: str(row, "osuBeatmapId", "osu_beatmap_id"),
    bpm: str(row, "bpm") || String(played.bpm ?? ""),
    duration:
      str(row, "totalLength", "length") ||
      (played.duration != null ? formatBeatmapDuration(played.duration) : ""),
    mods: row.mods ?? meta.mods,
    rankingMetric: readRankingMetric(
      row.rankingMetric ?? row.ranking_metric ?? meta.rankingMetric ?? meta.ranking_metric,
    ),
  }
}

export function bestAndAvg(
  plays: ScoreRow[],
  winCondition: WinCondition,
) {
  if (plays.length === 0) return { best: null, bestPlay: null, avg: null }
  const sorted = [...plays].sort((a, b) => comparePlaysByWinCondition(winCondition, a, b))
  const values = plays
    .map((play) => scoreMetricValue(winCondition, play))
    .filter((value) => Number.isFinite(value) && value > 0)
  return {
    best: values.length ? Math.max(...values) : null,
    bestPlay: sorted[0] ?? null,
    avg: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
  }
}

export function formatMetric(value: number | null, winCondition: WinCondition): string {
  if (value == null) return "—"
  if (winCondition === "accuracy") return `${(value * 100).toFixed(2)}%`
  return Math.round(value).toLocaleString()
}
