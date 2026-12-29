/** osu! helpers shared by mappools and team sheets. */

export {
  beatmapPreviewUrl,
  formatBeatmapDuration,
  modsFromSlot,
  mpMapCommand,
  mpModsCommand,
  mpCommandsForBeatmap,
  mpCommandsForMappool,
} from '@osutourney/contracts';

/** Full metadata returned by the authenticated osu! lookup proxy. */
export type OsuBeatmapLookup = {
  id: number
  /** Mode the map was made for: osu, taiko, fruits or mania. */
  mode?: string
  beatmapSetId?: number | null
  title?: string
  artist?: string
  difficulty?: string
  mapper?: string
  starRating?: number
  duration?: number
  bpm?: number
  circles?: number
  sliders?: number
  cs?: number
  hp?: number
  od?: number
  ar?: number
  maxCombo?: number
  coverUrl?: string
  songUrl?: string
  downloadLink?: string
  downloadDirectLink?: string
}

/** Beatmap (difficulty) id from an osu! link or a bare id; a link to the whole set names none. */
export function parseOsuBeatmapId(raw: string): string | null {
  const text = raw.trim()
  if (/^[1-9]\d*$/.test(text)) return text
  return (
    /osu\.ppy\.sh\/(?:beatmapsets\/\d+\/?#(?:osu|taiko|fruits|mania)\/|beatmaps\/|b\/)([1-9]\d*)/.exec(text)?.[1] ?? null
  )
}

/** CSS `url()` for a cover, quoted so no character in it can end the value. */
export function coverUrlValue(cover: string): string {
  return `url("${cover.replace(/["\\\n]/g, encodeURIComponent)}")`
}

/** The slot after this one: NM1 -> NM2. Without a number it stays as it is. */
export function nextSlot(slot: string): string {
  return slot.replace(/\d+$/, (value) => String(Number(value) + 1))
}

/** Base mods offered by the simplified freemod rule builder. */
export const FM_BASE_MODS = ["NM", "EZ", "HD", "HR", "DT", "HT", "FL", "NC"] as const

/** Combined slots that count as variants of a base mod. */
const MOD_VARIANTS: Record<string, string[]> = {
  NM: ["NM"],
  EZ: ["EZ", "EZHT", "EZDT"],
  HD: ["HD", "HDHR", "HDDT", "HDHT", "HDFL"],
  HR: ["HR", "HDHR", "HRDT"],
  DT: ["DT", "HDDT", "HRDT", "EZDT", "NC"],
  HT: ["HT", "HDHT", "EZHT"],
  FL: ["FL", "HDFL"],
  NC: ["NC"],
}

export function modVariantsOf(mod: string): string[] {
  return MOD_VARIANTS[mod.trim().toUpperCase()] ?? []
}
