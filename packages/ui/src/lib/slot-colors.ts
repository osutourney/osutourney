/**
 * Shared slot vocabulary and colors for mappools and team sheets.
 * Longest prefixes are matched first so HDHR wins over HD.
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

/** Original manager palette, kept so old and new UIs share one vocabulary. */
export const DEFAULT_SLOT_PREFIX_COLORS: Record<string, string> = {
  NM: "#71717A",
  HD: "#F59E0B",
  HR: "#F43F5E",
  DT: "#8B5CF6",
  HT: "#0EA5E9",
  EZ: "#10B981",
  FL: "#18181B",
  NC: "#A855F7",
  HDHR: "#F97316",
  HDDT: "#D946EF",
  HRDT: "#EF4444",
  HDHT: "#38BDF8",
  EZHT: "#34D399",
  EZDT: "#22C55E",
  HDFL: "#64748B",
  FM: "#0EA5E9",
  SP: "#14B8A6",
  HP: "#EC4899",
  TB: "#F97316",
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
  return colors?.[prefix] ?? DEFAULT_SLOT_PREFIX_COLORS[prefix] ?? "#71717a"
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
