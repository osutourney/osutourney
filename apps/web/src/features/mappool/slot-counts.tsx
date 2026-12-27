"use client"

import { beatmapSlotSortKey, slotPrefixOf, SlotChip } from "@osutourney/ui"

type Row = Record<string, unknown>

/** Beatmap count per mod slot prefix (NM, HD, HR, DT, FM, TB…), in canonical slot order. */
export function slotCountsOf(beatmaps: readonly Row[]): Array<{ prefix: string; count: number }> {
  const counts = new Map<string, number>()
  for (const row of beatmaps) {
    const slot = String(row.slot ?? "").trim()
    if (!slot) continue
    const prefix = slotPrefixOf(slot)
    counts.set(prefix, (counts.get(prefix) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([prefix, count]) => ({ prefix, count }))
    .sort((a, b) => beatmapSlotSortKey(a.prefix) - beatmapSlotSortKey(b.prefix))
}

export type SlotTally = { prefix: string; count: number }

/** Compact colored chip row from precomputed tallies (dashboard pool cards). */
export function SlotTallyChips({
  tallies,
  slotColors,
}: {
  tallies: readonly SlotTally[]
  slotColors?: Record<string, string> | null
}) {
  if (!tallies.length) return null
  const sorted = [...tallies].sort(
    (a, b) => beatmapSlotSortKey(a.prefix) - beatmapSlotSortKey(b.prefix),
  )
  return (
    <span className="slot-counts">
      {sorted.map(({ prefix, count }) => (
        <span key={prefix} className="slot-counts__item">
          <SlotChip slot={prefix} colors={slotColors} size="xs" />
          <span className="slot-counts__count">×{count}</span>
        </span>
      ))}
    </span>
  )
}

/** Compact "NM ×4 · HD ×2 · TB ×1" chip row for a pool or round. */
export function SlotCountChips({
  beatmaps,
  slotColors,
}: {
  beatmaps: readonly Row[]
  slotColors?: Record<string, string> | null
}) {
  return <SlotTallyChips tallies={slotCountsOf(beatmaps)} slotColors={slotColors} />
}
