"use client"

import { cn, type ClassValue } from "../lib/cn"
import { resolveSlotColor, slotPrefixOf } from "../lib/slot-colors"

/** Colored badge for a mappool / team-sheet slot (NM1, HDHR2, TB...). */
export function SlotChip({
  slot,
  colors,
  size = "sm",
  className,
}: {
  slot: string
  colors?: Record<string, string> | null
  size?: "xs" | "sm"
  className?: ClassValue
}) {
  const color = resolveSlotColor(slot, colors)
  return (
    <span
      data-slot="slot-chip"
      data-size={size}
      data-prefix={slotPrefixOf(slot)}
      className={cn("slot-chip", `slot-chip--${size}`, className)}
      style={{
        backgroundColor: `${color}26`,
        color,
        boxShadow: `inset 0 0 0 1px ${color}55`,
      }}
      title={`${slotPrefixOf(slot)} · ${color}`}
    >
      {slot}
    </span>
  )
}
