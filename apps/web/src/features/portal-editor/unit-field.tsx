"use client"

import { Input, cn } from "@osutourney/ui"
import { EntitySelect } from "@/components/entity-select"

export type CssUnit = "px" | "rem" | "%" | "em" | "auto"

export type UnitFieldPreset = {
  value: string
  label: string
}

const UNIT_OPTIONS: Array<{ value: CssUnit; label: string }> = [
  { value: "px", label: "px" },
  { value: "rem", label: "rem" },
  { value: "%", label: "%" },
  { value: "em", label: "em" },
  { value: "auto", label: "auto" },
]

/** Parse a CSS length string used by portal UnitField. */
export function parseCssLength(
  raw: string | number | undefined | null,
): { amount: string; unit: CssUnit } {
  if (raw === undefined || raw === null || raw === "") return { amount: "", unit: "px" }
  if (typeof raw === "number") return { amount: String(raw), unit: "px" }
  const trimmed = String(raw).trim()
  if (trimmed.toLowerCase() === "auto") return { amount: "", unit: "auto" }
  const match = trimmed.match(/^(-?\d+(?:\.\d+)?)(px|rem|%|em)?$/i)
  if (!match) return { amount: trimmed, unit: "px" }
  return {
    amount: match[1] ?? "",
    unit: (match[2]?.toLowerCase() as CssUnit | undefined) ?? "px",
  }
}

/** Serialize amount+unit for portal style DTOs (px omits the unit suffix). */
export function serializeCssLength(amount: string, unit: CssUnit): string | undefined {
  if (unit === "auto") return "auto"
  const trimmed = amount.trim()
  if (!trimmed) return undefined
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return undefined
  return unit === "px" ? trimmed : `${trimmed}${unit}`
}

/** Number + unit select (+ optional presets) for non-dev CSS lengths. */
export function UnitField({
  value,
  onChange,
  presets,
  allowAuto = true,
  ariaLabel,
  className,
}: {
  value: string | number | undefined | null
  onChange: (next: string | undefined) => void
  presets?: UnitFieldPreset[]
  allowAuto?: boolean
  ariaLabel?: string
  className?: string
}) {
  const parsed = parseCssLength(value)
  const units = allowAuto ? UNIT_OPTIONS : UNIT_OPTIONS.filter((u) => u.value !== "auto")

  return (
    <div className={cn("portal-unit-field", className)}>
      {presets?.length ? (
        <EntitySelect
          value={
            presets.some((p) => p.value === String(value ?? ""))
              ? String(value ?? "")
              : value != null && String(value) !== ""
                ? "__custom__"
                : ""
          }
          onValueChange={(next) => {
            if (!next || next === "__custom__") return
            onChange(next === "__empty__" ? undefined : next)
          }}
          options={[
            { value: "__empty__", label: "—" },
            ...presets.map((p) => ({ value: p.value, label: p.label })),
            { value: "__custom__", label: "Custom" },
          ]}
          placeholder="—"
        />
      ) : null}
      <div className="portal-unit-field__row">
        <Input
          inputMode="decimal"
          value={parsed.unit === "auto" ? "" : parsed.amount}
          disabled={parsed.unit === "auto"}
          aria-label={ariaLabel}
          placeholder="0"
          onChange={(e) => onChange(serializeCssLength(e.target.value, parsed.unit))}
        />
        <EntitySelect
          className="portal-unit-field__unit"
          size="sm"
          value={parsed.unit}
          onValueChange={(next) => {
            const unit = (next as CssUnit) || "px"
            onChange(serializeCssLength(parsed.amount || (unit === "auto" ? "" : "0"), unit))
          }}
          options={units}
        />
      </div>
    </div>
  )
}

export const SPACING_PRESETS: UnitFieldPreset[] = [
  { value: "0", label: "None" },
  { value: "8", label: "Compact" },
  { value: "16", label: "Normal" },
  { value: "32", label: "Wide" },
]

export const SIZE_PRESETS: UnitFieldPreset[] = [
  { value: "auto", label: "Auto" },
  { value: "100%", label: "Full" },
  { value: "50%", label: "Half" },
  { value: "720", label: "720px" },
]
