"use client"

import { IconChevronDown, IconChevronUp } from "@tabler/icons-react"
import type { ReactNode } from "react"
import { cn } from "../lib/cn"

export type NumberStepperProps = {
  /** Kept as a string so drafts can be empty while typing. */
  value: string | number
  onChange: (value: string) => void
  min?: number
  max?: number
  step?: number
  /** Short unit after the number (s, px, %, days). */
  unit?: ReactNode
  disabled?: boolean
  readOnly?: boolean
  id?: string
  placeholder?: string
  "aria-label"?: string
  /** Labels of the up / down buttons. */
  incrementLabel?: string
  decrementLabel?: string
  className?: string
  /** Off for values nobody steps through: scores, ports, ranks. */
  arrows?: boolean
}

function clamp(value: number, min?: number, max?: number) {
  if (min != null && value < min) return min
  if (max != null && value > max) return max
  return value
}

/** Pill-shaped number with stacked up/down arrows; replaces full-width number inputs. */
export function NumberStepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  disabled,
  readOnly,
  id,
  placeholder,
  "aria-label": ariaLabel,
  incrementLabel = "+",
  decrementLabel = "−",
  className,
  arrows = true,
}: NumberStepperProps) {
  const text = String(value ?? "")
  const current = Number(text)
  const base = text.trim() === "" || Number.isNaN(current) ? (min ?? 0) : current
  const locked = disabled || readOnly

  const nudge = (direction: 1 | -1) => {
    if (locked) return
    // Rounded so that decimal steps do not leave binary noise behind.
    onChange(String(clamp(Number((base + direction * step).toFixed(6)), min, max)))
  }

  return (
    <div
      className={cn("number-stepper", locked && "number-stepper--locked", className)}
      data-disabled={disabled ? "true" : undefined}
    >
      <input
        id={id}
        className="number-stepper__input"
        type="text"
        inputMode="numeric"
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        readOnly={readOnly}
        aria-label={ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number.isNaN(current) ? undefined : current}
        role="spinbutton"
        onChange={(event) => {
          const next = event.target.value.replace(/[^\d.-]/g, "")
          onChange(next)
        }}
        onBlur={() => {
          if (text.trim() === "" || Number.isNaN(current)) return
          const clamped = clamp(current, min, max)
          if (clamped !== current) onChange(String(clamped))
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp") {
            event.preventDefault()
            nudge(1)
          }
          if (event.key === "ArrowDown") {
            event.preventDefault()
            nudge(-1)
          }
        }}
      />
      {unit != null ? <span className="number-stepper__unit">{unit}</span> : null}
      {readOnly || !arrows ? null : (
        <span className="number-stepper__arrows">
          <button
            type="button"
            tabIndex={-1}
            className="number-stepper__arrow"
            aria-label={incrementLabel}
            disabled={disabled || (max != null && base >= max)}
            onClick={() => nudge(1)}
          >
            <IconChevronUp size={12} stroke={2.25} aria-hidden />
          </button>
          <button
            type="button"
            tabIndex={-1}
            className="number-stepper__arrow"
            aria-label={decrementLabel}
            disabled={disabled || (min != null && base <= min)}
            onClick={() => nudge(-1)}
          >
            <IconChevronDown size={12} stroke={2.25} aria-hidden />
          </button>
        </span>
      )}
    </div>
  )
}
