"use client"

import {
  DateField as UiDateField,
  DateTimeField as UiDateTimeField,
  Field,
  FieldLabel,
  formatDisplayDateTime,
} from "@osutourney/ui"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

/** @deprecated Prefer formatDisplayDateTime from @osutourney/ui */
export function formatWallClock(value: string): string {
  return formatDisplayDateTime(value, "en")
}

type RangeLabels = { start: string; end: string; empty: string }

export function pickerLabels(empty: string, t: (key: string) => string) {
  return {
    empty,
    today: t("common.today"),
    clear: t("common.clear"),
    time: t("common.time"),
    hour: t("common.hour"),
    minute: t("common.minute"),
    previousMonth: t("common.previousMonth"),
    nextMonth: t("common.nextMonth"),
    month: t("common.month"),
    year: t("common.year"),
  }
}

/**
 * Compact range trigger (`dd/mm/yyyy HH:mm - …`); popover holds two themed date-time pickers.
 * Values are wall-clock `YYYY-MM-DDTHH:mm` strings (tournament timezone).
 */
export function DateTimeRangeField({
  label,
  start,
  end,
  onChange,
  labels,
  disabled,
  min,
  max,
}: {
  label: string
  start: string
  end: string
  onChange: (next: { start: string; end: string }) => void
  labels: RangeLabels
  disabled?: boolean
  /** Earliest selectable day (`YYYY-MM-DD` or wall-clock datetime). */
  min?: string
  max?: string
}) {
  const { t, lng } = useSiteI18n()
  const shared = pickerLabels(labels.empty, t)
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <div className="datetime-field__range">
        <Field>
          <FieldLabel>{labels.start}</FieldLabel>
          <UiDateTimeField
            value={start}
            disabled={disabled}
            locale={lng}
            labels={shared}
            min={min}
            max={max}
            onChange={(next) => onChange({ start: next, end })}
          />
        </Field>
        <Field>
          <FieldLabel>{labels.end}</FieldLabel>
          <UiDateTimeField
            value={end}
            disabled={disabled}
            locale={lng}
            labels={shared}
            min={min}
            max={max}
            onChange={(next) => onChange({ start, end: next })}
          />
        </Field>
      </div>
    </Field>
  )
}

/** Single moment field (e.g. tournament starts). Pass `label` to wrap in Field. */
export function DateTimeField({
  label,
  value,
  onChange,
  empty,
  disabled,
  min,
  max,
  "aria-label": ariaLabel,
}: {
  label?: string
  value: string
  onChange: (next: string) => void
  empty?: string
  disabled?: boolean
  min?: string
  max?: string
  "aria-label"?: string
}) {
  const { t, lng } = useSiteI18n()
  const control = (
    <UiDateTimeField
      value={value}
      disabled={disabled}
      locale={lng}
      labels={pickerLabels(empty ?? t("common.pickDateTime"), t)}
      min={min}
      max={max}
      onChange={onChange}
    />
  )
  if (!label) {
    return (
      <span className="datetime-field__bare" aria-label={ariaLabel}>
        {control}
      </span>
    )
  }
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      {control}
    </Field>
  )
}

/** Date-only field (`YYYY-MM-DD`). */
export function DateField({
  label,
  value,
  onChange,
  empty,
  disabled,
  min,
  max,
}: {
  label?: string
  value: string
  onChange: (next: string) => void
  empty: string
  disabled?: boolean
  min?: string
  max?: string
}) {
  const { t, lng } = useSiteI18n()
  const control = (
    <UiDateField
      value={value}
      disabled={disabled}
      locale={lng}
      labels={pickerLabels(empty || t("common.pickDate"), t)}
      min={min}
      max={max}
      onChange={onChange}
    />
  )
  if (!label) return control
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      {control}
    </Field>
  )
}
