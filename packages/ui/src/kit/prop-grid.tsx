"use client"

import type { ComponentProps, ReactNode } from "react"
import { Switch } from "../components/switch"
import { cn } from "../lib/cn"
import { FieldHint, type FieldHintOption } from "./field-hint"

export type PropGridColumns = 1 | 2 | 3 | 4

/**
 * Compact property grid: short labels above small controls, related controls side by side.
 * Columns collapse on narrow screens (4 → 2 → 1).
 */
export function PropGrid({
  columns = 2,
  className,
  ...props
}: ComponentProps<"div"> & { columns?: PropGridColumns }) {
  return <div className={cn("prop-grid", `prop-grid--${columns}`, className)} {...props} />
}

export type PropFieldProps = {
  label: ReactNode
  /** Accessible name of the "?" button; defaults to the label when it is a string. */
  hintLabel?: string
  /** Explanation shown in the "?" popover (never under the field). */
  hint?: ReactNode
  /** Per-option explanations shown in the same popover. */
  hintOptions?: FieldHintOption[]
  /** Text that must stay visible (warnings, computed values). Keep it to one line. */
  note?: ReactNode
  /** Grid columns this field spans. `full` spans the whole row. */
  span?: 1 | 2 | 3 | "full"
  invalid?: boolean
  htmlFor?: string
  className?: string
  children: ReactNode
}

function hintName(label: ReactNode, hintLabel?: string) {
  if (hintLabel) return hintLabel
  return typeof label === "string" ? label : "Info"
}

/** One labelled cell of a `PropGrid`. */
export function PropField({
  label,
  hintLabel,
  hint,
  hintOptions,
  note,
  span,
  invalid,
  htmlFor,
  className,
  children,
}: PropFieldProps) {
  return (
    <div
      role="group"
      data-invalid={invalid ? "true" : undefined}
      className={cn("prop-field", span ? `prop-field--span-${span}` : null, className)}
    >
      <div className="prop-field__head">
        <label className="prop-field__label" htmlFor={htmlFor}>
          {label}
        </label>
        <FieldHint label={hintName(label, hintLabel)} options={hintOptions}>
          {hint}
        </FieldHint>
      </div>
      {children}
      {note != null ? <p className="prop-field__note">{note}</p> : null}
    </div>
  )
}

/** Label + "?" on the left, switch on the right — one line per toggle. */
export function PropSwitch({
  label,
  hintLabel,
  hint,
  checked,
  onCheckedChange,
  disabled,
  span,
  className,
}: {
  label: string
  hintLabel?: string
  hint?: ReactNode
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  span?: PropFieldProps["span"]
  className?: string
}) {
  return (
    <div className={cn("prop-switch", span ? `prop-field--span-${span}` : null, className)}>
      <div className="prop-field__head">
        <span className="prop-switch__label">{label}</span>
        <FieldHint label={hintLabel ?? label}>{hint}</FieldHint>
      </div>
      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange(Boolean(next))}
        aria-label={label}
      />
    </div>
  )
}
