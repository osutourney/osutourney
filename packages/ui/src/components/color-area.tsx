"use client"

import { useState, type KeyboardEvent, type PointerEvent } from "react"
import { hexToHsv, hsvToHex, type Hsv } from "../lib/hsv"
import { Slider } from "./slider"

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/** Saturation and brightness square with a hue slider under it. */
export function ColorArea({
  value,
  onChange,
  disabled,
  label,
}: {
  /** `#rrggbb` */
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  label: string
}) {
  // Kept apart from `value`: a grey has no hue, and it would jump back to red.
  const [picked, setPicked] = useState<Hsv>(() => hexToHsv(value))
  const hsv = hsvToHex(picked) === value.toLowerCase() ? picked : hexToHsv(value)

  const pick = (next: Partial<Hsv>) => {
    if (disabled) return
    const merged = { ...hsv, ...next }
    setPicked(merged)
    onChange(hsvToHex(merged))
  }
  const pickAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    pick({
      s: clamp((event.clientX - box.left) / box.width),
      v: 1 - clamp((event.clientY - box.top) / box.height),
    })
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 0.1 : 0.02
    const moves: Record<string, Partial<Hsv>> = {
      ArrowLeft: { s: clamp(hsv.s - step) },
      ArrowRight: { s: clamp(hsv.s + step) },
      ArrowUp: { v: clamp(hsv.v + step) },
      ArrowDown: { v: clamp(hsv.v - step) },
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    pick(move)
  }

  return (
    <div className="color-area">
      <div
        className="color-area__square"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuetext={value}
        aria-valuenow={Math.round(hsv.s * 100)}
        aria-disabled={disabled || undefined}
        style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          pickAt(event)
        }}
        onPointerMove={(event) => {
          if (event.buttons) pickAt(event)
        }}
        onKeyDown={onKeyDown}
      >
        <span
          className="color-area__dot"
          style={{ insetInlineStart: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: value }}
        />
      </div>
      <Slider
        className="color-area__hue"
        value={[hsv.h]}
        max={359}
        disabled={disabled}
        thumbLabel={label}
        onValueChange={(next) => pick({ h: typeof next === "number" ? next : (next[0] ?? 0) })}
      />
    </div>
  )
}
