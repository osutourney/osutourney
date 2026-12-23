/** osu! helpers shared by mappools and team sheets. */

export {
  beatmapPreviewUrl,
  formatBeatmapDuration,
  modsFromSlot,
  mpMapCommand,
  mpModsCommand,
  mpCommandsForBeatmap,
  mpCommandsForMappool,
} from "@osutourney/contracts"

/** Full metadata returned by the authenticated osu! lookup proxy. */
export type OsuBeatmapLookup = {
  id: number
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
