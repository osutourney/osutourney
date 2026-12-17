/** osu! helpers shared by mappools and team sheets. */

import { slotPrefixOf } from "@osutourney/ui"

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

export function beatmapPreviewUrl(
  songUrl?: string | null,
  beatmapSetId?: string | number | null,
): string | undefined {
  const song = typeof songUrl === "string" ? songUrl.trim() : ""
  if (song) return /^https?:\/\//i.test(song) ? song : `https://${song}`
  if (beatmapSetId == null || beatmapSetId === "") return undefined
  return `https://b.ppy.sh/preview/${beatmapSetId}.mp3`
}

export function formatBeatmapDuration(seconds?: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—"
  const total = Math.round(seconds)
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  return `${minutes}:${rest.toString().padStart(2, "0")}`
}

const SLOT_MODS: Record<string, string[]> = {
  NM: [],
  HD: ["HD"],
  HR: ["HR"],
  DT: ["DT"],
  HT: ["HT"],
  EZ: ["EZ"],
  FL: ["FL"],
  NC: ["NC"],
  HDHR: ["HD", "HR"],
  HDDT: ["HD", "DT"],
  HRDT: ["HR", "DT"],
  HDHT: ["HD", "HT"],
  EZHT: ["EZ", "HT"],
  EZDT: ["EZ", "DT"],
  HDFL: ["HD", "FL"],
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

export function modsFromSlot(slot?: string | null, slotMods?: unknown): string[] {
  const prefix = slotPrefixOf(slot ?? "")
  if (prefix === "FM" || prefix === "TB") return []
  if (prefix === "SP" || prefix === "HP") {
    return Array.isArray(slotMods)
      ? slotMods
          .map((mod) => String(mod).toUpperCase())
          .filter((mod) => mod !== "FM" && mod !== "NM")
      : []
  }
  return SLOT_MODS[prefix] ?? []
}

export function mpMapCommand(beatmapId?: string | number | null): string {
  if (beatmapId == null || beatmapId === "") return ""
  return `!mp map ${beatmapId}`
}

export function mpModsCommand(mods: string[], options: { freemod?: boolean; nf?: boolean } = {}) {
  const list = mods
    .map((mod) => mod.toUpperCase())
    .filter((mod) => mod !== "NM" && mod !== "FM")
  const withNf = options.nf ? ["NF", ...list] : list
  if (options.freemod) return `!mp mods Freemod${withNf.length ? ` ${withNf.join(" ")}` : ""}`
  return withNf.length ? `!mp mods ${withNf.join(" ")}` : "!mp mods NF"
}

export function mpCommandsForBeatmap(
  beatmapId: string | number | null | undefined,
  slot: string | null | undefined,
  options: { slotMods?: unknown; freemod?: boolean; nf?: boolean; header?: boolean } = {},
): string {
  const mapCommand = mpMapCommand(beatmapId)
  if (!mapCommand) return ""
  const mods = modsFromSlot(slot, options.slotMods)
  const lines: string[] = []
  if (options.header !== false && slot) lines.push(`# ${slot}`)
  lines.push(mapCommand)
  const prefix = slotPrefixOf(slot ?? "")
  lines.push(mpModsCommand(mods, { freemod: options.freemod ?? prefix === "FM", nf: options.nf }))
  return lines.join("\n")
}

export function mpCommandsForMappool(
  maps: Array<{ beatmapId?: string | number | null; slot?: string | null; mods?: unknown }>,
  options: { nf?: boolean } = {},
): string {
  return maps
    .map((map) => mpCommandsForBeatmap(map.beatmapId, map.slot, { slotMods: map.mods, nf: options.nf }))
    .filter(Boolean)
    .join("\n")
}
