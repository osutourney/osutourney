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
}: {
  text: string
  empty: string
  disabled?: boolean
  className?: ClassValue
}) {
  return (
    <PopoverTrigger
      type="button"
      disabled={disabled}
      className={cn("input date-field", className)}
      data-empty={text ? undefined : "true"}
    >
      {text || empty}
    </PopoverTrigger>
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
}: DateFieldProps) {
  const [open, setOpen] = useState(false)
  const empty = labels?.empty ?? "Pick a date"
  const text = formatDisplayDate(value, locale)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PickerTrigger text={text} empty={empty} disabled={disabled} className={className} />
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
      <PickerTrigger text={text} empty={empty} disabled={disabled} className={className} />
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
            <Select
              value={parts.hour}
              disabled={!parts.date || disabled}
              onValueChange={(hour) => {
                if (hour == null) return
                commit({ hour })
              }}
            >
              <SelectTrigger size="sm" aria-label={labels?.hour ?? "Hour"}>
                <SelectValue>{parts.hour}</SelectValue>
              </SelectTrigger>
              <SelectContent align="end">
                {HOURS.map((hour) => (
                  <SelectItem key={hour} value={hour}>
                    {hour}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span aria-hidden="true">:</span>
            <Select
              value={parts.minute}
              disabled={!parts.date || disabled}
              onValueChange={(minute) => {
                if (minute == null) return
                commit({ minute })
              }}
            >
              <SelectTrigger size="sm" aria-label={labels?.minute ?? "Minute"}>
                <SelectValue>{parts.minute}</SelectValue>
              </SelectTrigger>
              <SelectContent align="end">
                {MINUTES.map((minute) => (
                  <SelectItem key={minute} value={minute}>
                    {minute}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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

export { formatDateValue, parseDateValue }
