"use client"

import {
  Combobox,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@osutourney/ui"
import { useMemo } from "react"
import { FormField, type FormFieldOptionHelp } from "@/components/form-field"
import { FONT_OPTIONS } from "./branding-draft"

export type ThemeT = (key: string, vars?: Record<string, string | number>) => string

export type ThemeOption = { value: string; label: string }

/**
 * Closed theme select: empty stored value shows the concrete platform default
 * (no separate "Default" sentinel).
 */
export function ThemeSelectField({
  label,
  value,
  options,
  onChange,
  fallbackValue,
  description,
  optionsHelp,
}: {
  label: string
  value: string
  options: ThemeOption[]
  onChange: (value: string) => void
  /** Concrete engine default when the stored value is empty. */
  fallbackValue: string
  description?: string
  optionsHelp?: FormFieldOptionHelp[]
}) {
  const selected = value || fallbackValue
  return (
    <FormField label={label} description={description} optionsHelp={optionsHelp}>
      <Select
        value={selected}
        onValueChange={(next) => {
          const nextValue = String(next)
          onChange(nextValue === fallbackValue ? "" : nextValue)
        }}
      >
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FormField>
  )
}

/** Number input where an empty value means "use the default". */
export function ThemeNumberField({
  label,
  value,
  min,
  max,
  step,
  invalid,
  hint,
  onChange,
}: {
  label: string
  value: string
  min: number
  max: number
  step: number
  invalid?: boolean
  hint?: string
  onChange: (value: string) => void
}) {
  return (
    <FormField label={label} description={hint}>
      <Input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </FormField>
  )
}

/**
 * Closed font selector: curated families plus any custom uploads passed in as
 * extra options. Free typing is disabled (`strict`).
 */
export function FontCombobox({
  label,
  value,
  placeholder,
  invalid,
  onChange,
  customOptions = [],
  description,
}: {
  label: string
  value: string
  placeholder: string
  description?: string
  invalid?: boolean
  onChange: (value: string) => void
  /** Uploaded custom fonts appear as selectable options. */
  customOptions?: string[]
  t: ThemeT
}) {
  const names = useMemo(() => {
    const curated = FONT_OPTIONS.map((option) => option.name)
    const extras = customOptions.filter((name) => name && !curated.includes(name))
    return [...curated, ...extras]
  }, [customOptions])
  return (
    <FormField label={label} description={description}>
      <Combobox
        value={value}
        options={names}
        placeholder={placeholder}
        aria-label={label}
        invalid={invalid}
        strict
        onValueChange={(next) => onChange(next.slice(0, 80))}
      />
    </FormField>
  )
}
