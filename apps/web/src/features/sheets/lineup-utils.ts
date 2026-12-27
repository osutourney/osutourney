export type LineupEntryDraft = {
  beatmap_id: string
  beatmapSlot: string
  beatmapTitle: string
  beatmapArtistName: string
  beatmapIndex: string
  starter_player_ids: string[]
  substitute_player_ids: string[]
  /** Preserved fields from unknown slot payloads */
  extra?: Record<string, unknown>
}

export type LineupStorageShape = "array" | "slots"

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function readString(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const v = row[key]
    if (v != null && v !== "") return String(v)
  }
  return ""
}

function readIds(row: Record<string, unknown>, ...keys: string[]): string[] {
  for (const key of keys) {
    const v = row[key]
    if (Array.isArray(v)) return v.map((id) => String(id)).filter(Boolean)
  }
  return []
}

export function lineupStorageShape(lineup: unknown): LineupStorageShape {
  if (Array.isArray(lineup)) return "array"
  const rec = asRecord(lineup)
  if (rec && Array.isArray(rec.slots)) return "slots"
  return "array"
}

export function parseLineupEntries(lineup: unknown): LineupEntryDraft[] {
  if (Array.isArray(lineup)) {
    return lineup
      .map((raw) => normalizeEntry(raw))
      .filter((e): e is LineupEntryDraft => e != null)
  }
  const rec = asRecord(lineup)
  if (rec && Array.isArray(rec.slots)) {
    return rec.slots
      .map((raw) => normalizeEntry(raw))
      .filter((e): e is LineupEntryDraft => e != null)
  }
  return []
}

function normalizeEntry(raw: unknown): LineupEntryDraft | null {
  const row = asRecord(raw)
  if (!row) return null
  const known = new Set([
    "beatmap_id",
    "beatmapId",
    "beatmapSlot",
    "beatmapTitle",
    "beatmapArtistName",
    "beatmapIndex",
    "starter_player_ids",
    "starterPlayerIds",
    "substitute_player_ids",
    "substitutePlayerIds",
  ])
  const extra: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) {
    if (!known.has(k)) extra[k] = v
  }
  return {
    beatmap_id: readString(row, "beatmap_id", "beatmapId"),
    beatmapSlot: readString(row, "beatmapSlot", "slot", "index"),
    beatmapTitle: readString(row, "beatmapTitle", "title"),
    beatmapArtistName: readString(row, "beatmapArtistName", "artist"),
    beatmapIndex: readString(row, "beatmapIndex", "beatmap_index"),
    starter_player_ids: readIds(row, "starter_player_ids", "starterPlayerIds"),
    substitute_player_ids: readIds(row, "substitute_player_ids", "substitutePlayerIds"),
    extra: Object.keys(extra).length ? extra : undefined,
  }
}

export function entryToApiRow(entry: LineupEntryDraft): Record<string, unknown> {
  return {
    ...(entry.extra ?? {}),
    beatmap_id: entry.beatmap_id,
    beatmapSlot: entry.beatmapSlot,
    beatmapTitle: entry.beatmapTitle,
    ...(entry.beatmapArtistName ? { beatmapArtistName: entry.beatmapArtistName } : {}),
    ...(entry.beatmapIndex ? { beatmapIndex: entry.beatmapIndex } : {}),
    starter_player_ids: entry.starter_player_ids,
    substitute_player_ids: entry.substitute_player_ids,
  }
}

export function serializeLineup(
  entries: LineupEntryDraft[],
  shape: LineupStorageShape,
): unknown[] | { slots: Record<string, unknown>[] } {
  const rows = entries.map(entryToApiRow)
  if (shape === "slots") return { slots: rows }
  return rows
}

export function emptyLineupEntry(index: number): LineupEntryDraft {
  return {
    beatmap_id: "",
    beatmapSlot: `NM${index + 1}`,
    beatmapTitle: "",
    beatmapArtistName: "",
    beatmapIndex: "",
    starter_player_ids: [],
    substitute_player_ids: [],
  }
}