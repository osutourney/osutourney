/**
 * Mappool slots shared by the apps and the API: names, colors and order (longest prefixes are
 * matched first so HDHR wins over HD), and the `!mp` commands that load a map. Pure.
 */

export const SLOT_PREFIXES = [
  "NM",
  "HD",
  "HR",
  "DT",
  "HT",
  "EZ",
  "FL",
  "NC",
  "HDHR",
  "HDDT",
  "HRDT",
  "HDHT",
  "EZHT",
  "EZDT",
  "HDFL",
  "FM",
  "SP",
  "HP",
  "TB",
] as const

export type SlotPrefix = (typeof SLOT_PREFIXES)[number]

/** Default palette of the slots: one recognizable color per prefix, NoMod in green. */
export const DEFAULT_SLOT_PREFIX_COLORS: Record<string, string> = {
  NM: "#22C55E",
  HD: "#F59E0B",
  HR: "#F43F5E",
  DT: "#8B5CF6",
  HT: "#0EA5E9",
  EZ: "#10B981",
  FL: "#A1A1AA",
  NC: "#A855F7",
  HDHR: "#F97316",
  HDDT: "#D946EF",
  HRDT: "#EF4444",
  HDHT: "#38BDF8",
  EZHT: "#34D399",
  EZDT: "#84CC16",
  HDFL: "#64748B",
  FM: "#0EA5E9",
  SP: "#14B8A6",
  HP: "#EC4899",
  TB: "#F97316",
}

/**
 * Defaults that changed (NoMod was grey; Flashlight nearly black, unreadable on a dark theme).
 * Saving any slot color stored the whole palette, so a stored old default is no choice.
 */
const LEGACY_DEFAULTS: Record<string, string> = { NM: "#71717a", FL: "#18181b" }

function ownSlotColor(prefix: string, colors?: Record<string, string> | null): string | undefined {
  const color = colors?.[prefix]
  return color && color.toLowerCase() === LEGACY_DEFAULTS[prefix] ? undefined : color
}

/** The default palette with the colors someone chose on top. */
export function withDefaultSlotColors(
  colors?: Record<string, string> | null,
): Record<string, string> {
  const merged = { ...DEFAULT_SLOT_PREFIX_COLORS, ...colors }
  merged.NM = ownSlotColor("NM", colors) ?? DEFAULT_SLOT_PREFIX_COLORS.NM!
  return merged
}

const PREFIX_RANK: Record<string, number> = Object.fromEntries(
  SLOT_PREFIXES.map((prefix, index) => [prefix, index]),
)

export function slotPrefixOf(slot: string): string {
  const normalized = slot.trim().toUpperCase()
  const longest = [...SLOT_PREFIXES].sort((a, b) => b.length - a.length)
  for (const prefix of longest) {
    if (normalized === prefix) return prefix
    if (normalized.startsWith(prefix) && /^\d+$/.test(normalized.slice(prefix.length))) {
      return prefix
    }
  }
  return /^[A-Z]+/.exec(normalized)?.[0] ?? "?"
}

export function resolveSlotColor(
  slot: string,
  colors?: Record<string, string> | null,
): string {
  const prefix = slotPrefixOf(slot)
  return ownSlotColor(prefix, colors) ?? DEFAULT_SLOT_PREFIX_COLORS[prefix] ?? "#71717a"
}

export function beatmapSlotSortKey(slot: string): number {
  const match = /^([A-Z]+)(\d*)$/i.exec(slot.trim())
  if (!match) return Number.MAX_SAFE_INTEGER
  const rank = PREFIX_RANK[match[1]!.toUpperCase()]
  if (rank == null) return Number.MAX_SAFE_INTEGER - 1
  return rank * 100 + (match[2] ? Number(match[2]) : 0)
}

export function sortBySlot<T>(items: readonly T[], slotOf: (item: T) => string): T[] {
  return [...items].sort(
    (a, b) => beatmapSlotSortKey(slotOf(a)) - beatmapSlotSortKey(slotOf(b)),
  )
}

/** Color contrast helper: dark text on light swatches, light text otherwise. */
export function slotTextColor(hex: string): string {
  const raw = hex.replace("#", "")
  if (!/^[0-9a-f]{6}$/i.test(raw)) return "#ffffff"
  const r = parseInt(raw.slice(0, 2), 16)
  const g = parseInt(raw.slice(2, 4), 16)
  const b = parseInt(raw.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#18181b" : "#ffffff"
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

/** `mode`: 0 osu!, 1 taiko, 2 catch, 3 mania; osu! maps are converted to it. */
export function mpMapCommand(beatmapId?: string | number | null, mode?: number): string {
  if (beatmapId == null || beatmapId === "") return ""
  return mode ? `!mp map ${beatmapId} ${mode}` : `!mp map ${beatmapId}`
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
  options: { slotMods?: unknown; freemod?: boolean; nf?: boolean; header?: boolean; mode?: number } = {},
): string {
  const mapCommand = mpMapCommand(beatmapId, options.mode)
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
  options: { nf?: boolean; mode?: number } = {},
): string {
  return maps
    .map((map) => mpCommandsForBeatmap(map.beatmapId, map.slot, { slotMods: map.mods, nf: options.nf, mode: options.mode }))
    .filter(Boolean)
    .join("\n")
}
