"use client"

import type { MouseEvent, PointerEvent } from "react"
import { pad2, type AvailabilityStatus } from "@/lib/availability-grid"

export type HourGridColumn = { key: string; label: string }

export function AvailabilityHourGrid({
  columns,
  statusAt,
  onCellPointerDown,
  onCellPointerEnter,
  onCellClick,
  isSelected,
  isCellDisabled,
  disabled,
}: {
  columns: HourGridColumn[]
  statusAt: (columnKey: string, hour: number) => AvailabilityStatus
  onCellPointerDown?: (
    columnKey: string,
    hour: number,
    event: PointerEvent<HTMLButtonElement>,
  ) => void
  onCellPointerEnter?: (
    columnKey: string,
    hour: number,
    event: PointerEvent<HTMLButtonElement>,
  ) => void
  onCellClick?: (
    columnKey: string,
    hour: number,
    event: MouseEvent<HTMLButtonElement>,
  ) => void
  isSelected?: (columnKey: string, hour: number) => boolean
  /** Per-cell lock (e.g. past calendar days). */
  isCellDisabled?: (columnKey: string, hour: number) => boolean
  disabled?: boolean
}) {
  const interactive = Boolean(onCellPointerDown || onCellClick) && !disabled

  return (
    <div className="availability-grid">
      <div
        className="availability-grid__table"
        style={{
          gridTemplateColumns: `2.5rem repeat(${columns.length}, minmax(2.25rem, 1fr))`,
        }}
      >
        <div />
        {columns.map((col) => (
          <div key={col.key} className="availability-grid__day">
            {col.label}
          </div>
        ))}
        {Array.from({ length: 24 }, (_, hour) => (
          <div key={hour} className="availability-grid__row">
            <div className="availability-grid__hour">{pad2(hour)}</div>
            {columns.map((col) => {
              const status = statusAt(col.key, hour)
              const selected = isSelected?.(col.key, hour) ?? false
              const cellLocked = isCellDisabled?.(col.key, hour) ?? false
              const cellInteractive = interactive && !cellLocked
              return (
                <button
                  key={`${col.key}-${hour}`}
                  type="button"
                  disabled={!cellInteractive}
                  aria-pressed={selected}
                  aria-label={`${col.label} ${pad2(hour)}:00 ${status}`}
                  className={`availability-grid__cell availability-grid__cell--${status}${selected ? " is-selected" : ""}${cellLocked ? " is-locked" : ""}`}
                  onPointerDown={(event) => {
                    if (event.button !== 0 || cellLocked) return
                    onCellPointerDown?.(col.key, hour, event)
                  }}
                  onPointerEnter={(event) => {
                    if (cellLocked) return
                    onCellPointerEnter?.(col.key, hour, event)
                  }}
                  onClick={(event) => {
                    if (cellLocked) return
                    onCellClick?.(col.key, hour, event)
                  }}
                  onContextMenu={(event) => event.preventDefault()}
                />
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
