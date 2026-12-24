"use client"

import { Button, cn, resolveSlotColor, slotTextColor } from "@osutourney/ui"
import type { CSSProperties } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./slot-filter.css"

/** One button per mod of a list of maps, in the color of its slot; "" is all of them. */
export function SlotFilter({
  groups,
  value,
  colors,
  onChange,
  className,
}: {
  groups: string[]
  value: string
  colors?: Record<string, string> | null
  onChange: (group: string) => void
  className?: string
}) {
  const { t } = useSiteI18n()
  return (
    <div className={cn("slot-filter", className)}>
      {["", ...groups].map((group) => {
        const color = resolveSlotColor(group, colors)
        return (
          <Button
            key={group || "all"}
            size="xs"
            variant={value === group ? "default" : "outline"}
            aria-pressed={value === group}
            className={group ? "slot-filter__mod" : undefined}
            style={
              group
                ? ({
                    ["--slot-filter-color" as string]: color,
                    ["--slot-filter-ink" as string]: slotTextColor(color),
                  } as CSSProperties)
                : undefined
            }
            onClick={() => onChange(group)}
          >
            {group || t("dashboard:sheets.filterModsAll")}
          </Button>
        )
      })}
    </div>
  )
}
