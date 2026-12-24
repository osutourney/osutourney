"use client"

import { useMemo, useState } from "react"
import { cn, type ClassValue } from "../lib/cn"
import { Button } from "./button"
import { Calendar, formatDateValue, parseDateValue } from "./calendar"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select"

const DATE_TIME = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?/

function pad2(value: number): string {
  return String(value).padStart(2, "0")
}

function splitDateTime(value: string | null | undefined): {
  date: string
  hour: string
  minute: string
} {
  const match = DATE_TIME.exec(String(value ?? "").trim())
  if (!match) return { date: "", hour: "00", minute: "00" }
  return {
    date: match[1] ?? "",
    hour: match[2] ?? "00",
    minute: match[3] ?? "00",
  }
}

/** `YYYY-MM-DD` → `dd/mm/yyyy`. */
export function formatDisplayDate(value: string, locale = "en"): string {
  const date = parseDateValue(value)
  if (!date) return ""
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date)
}

/** `YYYY-MM-DDTHH:mm` → localized `dd/mm/yyyy HH:mm` (wall clock, no TZ shift). */
export function formatDisplayDateTime(value: string, locale = "en"): string {
  const { date, hour, minute } = splitDateTime(value)
  const day = formatDisplayDate(date, locale)
  return day ? `${day} ${hour}:${minute}` : ""
}

const HOURS = Array.from({ length: 24 }, (_, i) => pad2(i))
const MINUTES = Array.from({ length: 60 }, (_, i) => pad2(i))

type PickerLabels = {
  empty?: string
  today?: string
  clear?: string
  time?: string
  hour?: string
  minute?: string
  previousMonth?: string
  nextMonth?: string
  month?: string
  year?: string
}

function PickerTrigger({
  text,
  empty,
  disabled,
  className,
  label,
}: {
  text: string
  empty: string
  disabled?: boolean
  className?: ClassValue
  /** Name of the field, read together with its value. */
  label?: string
}) {
  return (
    <PopoverTrigger
      type="button"
      aria-label={label ? `${label}: ${text || empty}` : undefined}
      disabled={disabled}
      className={cn("input date-field", className)}
      data-empty={text ? undefined : "true"}
    >
      {text || empty}
    </PopoverTrigger>
  )
}

/** Hour and minute, each in its own list. */
function TimeSelects({
  hour,
  minute,
  disabled,
  labels,
  onChange,
}: {
  hour: string
  minute: string
  disabled?: boolean
  labels?: PickerLabels
  onChange: (next: { hour?: string; minute?: string }) => void
}) {
  const list = (value: string, options: string[], label: string, pick: (next: string) => void) => (
    <Select
      value={value || null}
      disabled={disabled}
      onValueChange={(next) => {
        if (next != null) pick(next)
      }}
    >
      <SelectTrigger size="sm" aria-label={label}>
        <SelectValue>{value || "--"}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
  return (
    <>
      {list(hour, HOURS, labels?.hour ?? "Hour", (next) => onChange({ hour: next }))}
      <span aria-hidden="true">:</span>
      {list(minute, MINUTES, labels?.minute ?? "Minute", (next) => onChange({ minute: next }))}
    </>
  )
}

/** Time of day (`HH:mm`). Prefer over native `type="time"`. */
export function TimeField({
  value,
  onChange,
  disabled,
  labels,
  "aria-label": ariaLabel,
}: {
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  labels?: PickerLabels
  "aria-label"?: string
}) {
  const [hour = "", minute = ""] = /^(\d{2}):(\d{2})/.exec(value)?.slice(1) ?? []
  return (
    <span className="date-time-field__time-row" role="group" aria-label={ariaLabel}>
      <TimeSelects
        hour={hour}
        minute={minute}
        disabled={disabled}
        labels={labels}
        onChange={(next) => onChange(`${next.hour ?? (hour || "00")}:${next.minute ?? (minute || "00")}`)}
      />
    </span>
  )
}

export type DateFieldProps = {
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  locale?: string
  className?: ClassValue
  labels?: PickerLabels
  min?: string
  max?: string
  "aria-label"?: string
}

/** Themed date picker (`YYYY-MM-DD`). Prefer over native `type="date"`. */
export function DateField({
  value,
  onChange,
  disabled,
  locale = "en",
  className,
  labels,
  min,
  max,
  "aria-label": ariaLabel,
}: DateFieldProps) {
  const [open, setOpen] = useState(false)
  const empty = labels?.empty ?? "Pick a date"
  const text = formatDisplayDate(value, locale)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PickerTrigger text={text} empty={empty} disabled={disabled} className={className} label={ariaLabel} />
      <PopoverContent className="date-time-field" align="start">
        <Calendar
          value={value}
          locale={locale}
          min={min}
          max={max}
          labels={labels}
          onSelect={(next) => {
            onChange(next)
            setOpen(false)
          }}
        />
        {value ? (
          <div className="date-time-field__actions">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange("")
                setOpen(false)
              }}
            >
              {labels?.clear ?? "Clear"}
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

export type DateTimeFieldProps = {
  /** Wall-clock `YYYY-MM-DDTHH:mm`. */
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  locale?: string
  className?: ClassValue
  labels?: PickerLabels
  min?: string
  max?: string
  "aria-label"?: string
}

/** Themed date + time picker. Prefer over native `type="datetime-local"`. */
export function DateTimeField({
  value,
  onChange,
  disabled,
  locale = "en",
  className,
  labels,
  min,
  max,
  "aria-label": ariaLabel,
}: DateTimeFieldProps) {
  const [open, setOpen] = useState(false)
  const empty = labels?.empty ?? "Pick date and time"
  const parts = useMemo(() => splitDateTime(value), [value])
  const text = formatDisplayDateTime(value, locale)

  function commit(next: { date?: string; hour?: string; minute?: string }) {
    const date = next.date ?? parts.date
    if (!date || !parseDateValue(date)) {
      onChange("")
      return
    }
    const hour = next.hour ?? parts.hour
    const minute = next.minute ?? parts.minute
    onChange(`${date}T${hour}:${minute}`)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PickerTrigger text={text} empty={empty} disabled={disabled} className={className} label={ariaLabel} />
      <PopoverContent className="date-time-field" align="start">
        <Calendar
          value={parts.date}
          locale={locale}
          min={min}
          max={max}
          labels={labels}
          onSelect={(date) => {
            const hour = parts.date ? parts.hour : pad2(new Date().getHours())
            const minute = parts.date ? parts.minute : pad2(new Date().getMinutes())
            commit({ date, hour, minute })
          }}
        />
        <div className="date-time-field__time">
          <div className="date-time-field__time-row">
            <span className="date-time-field__time-label">{labels?.time ?? "Time"}</span>
            <TimeSelects
              hour={parts.hour}
              minute={parts.minute}
              disabled={!parts.date || disabled}
              labels={labels}
              onChange={commit}
            />
          </div>
        </div>
        {value ? (
          <div className="date-time-field__actions">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange("")
                setOpen(false)
              }}
            >
              {labels?.clear ?? "Clear"}
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}


