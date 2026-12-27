"use client"

import { useEffect, useMemo, useState } from "react"
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react"
import { cn, type ClassValue } from "../lib/cn"
import { useUiLabels } from "../lib/ui-labels"
import { Button } from "./button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select"

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/

export function parseDateValue(value: string | null | undefined): Date | null {
  const match = YMD.exec(String(value ?? "").slice(0, 10))
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  return date
}

export function formatDateValue(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

function addMonths(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1)
}

/** Monday-first week index 0..6 for a local date. */
function mondayIndex(date: Date): number {
  return (date.getDay() + 6) % 7
}

function buildWeeks(view: Date): Date[][] {
  const first = new Date(view.getFullYear(), view.getMonth(), 1)
  const start = new Date(first)
  start.setDate(first.getDate() - mondayIndex(first))
  const weeks: Date[][] = []
  const cursor = new Date(start)
  for (let w = 0; w < 6; w += 1) {
    const week: Date[] = []
    for (let d = 0; d < 7; d += 1) {
      week.push(new Date(cursor))
      cursor.setDate(cursor.getDate() + 1)
    }
    weeks.push(week)
  }
  return weeks
}

export type CalendarProps = {
  /** Selected day as `YYYY-MM-DD`, or empty. */
  value?: string | null
  onSelect?: (next: string) => void
  locale?: string
  className?: ClassValue
  /** Earliest selectable day (`YYYY-MM-DD`). */
  min?: string
  /** Latest selectable day (`YYYY-MM-DD`). */
  max?: string
  labels?: {
    today?: string
    previousMonth?: string
    nextMonth?: string
    month?: string
    year?: string
  }
}

/** Themed month grid (Mon–Sun). Values are wall-clock calendar dates, no TZ conversion. */
export function Calendar({
  value,
  onSelect,
  locale = "en",
  className,
  min,
  max,
  labels,
}: CalendarProps) {
  const todayLabel = labels?.today ?? "Today"
  const prevLabel = labels?.previousMonth ?? "Previous month"
  const nextLabel = labels?.nextMonth ?? "Next month"
  const monthLabel = labels?.month ?? "Month"
  const yearLabel = labels?.year ?? "Year"
  const selected = parseDateValue(value)
  const minDate = parseDateValue(min)
  const maxDate = parseDateValue(max)
  const today = startOfDay(new Date())
  const uiLabels = useUiLabels()
  const [view, setView] = useState(() => startOfDay(selected ?? today))

  useEffect(() => {
    if (selected) setView(new Date(selected.getFullYear(), selected.getMonth(), 1))
  }, [value])

  const weeks = useMemo(() => buildWeeks(view), [view])
  const weekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: "short" })
    // 2024-01-01 was a Monday.
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, 1 + i)))
  }, [locale])
  const months = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { month: "long" })
    return Array.from({ length: 12 }, (_, i) => fmt.format(new Date(2020, i, 1)))
  }, [locale])

  const year = view.getFullYear()
  const month = view.getMonth()
  const yearOptions = useMemo(() => {
    const center = selected?.getFullYear() ?? today.getFullYear()
    const from = Math.min(center - 12, year - 5)
    const to = Math.max(center + 12, year + 5)
    return Array.from({ length: to - from + 1 }, (_, i) => from + i)
  }, [selected, today, year])

  function isDisabled(day: Date): boolean {
    if (minDate && day < minDate) return true
    if (maxDate && day > maxDate) return true
    return false
  }

  return (
    <div className={cn("calendar", className)} data-slot="calendar">
      <div className="calendar__months">
        <div className="calendar__month">
          <div className="calendar__nav">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="calendar__nav-button"
              aria-label={prevLabel}
              onClick={() => setView((current) => addMonths(current, -1))}
            >
              <IconChevronLeft className="calendar__chevron" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="calendar__nav-button"
              aria-label={nextLabel}
              onClick={() => setView((current) => addMonths(current, 1))}
            >
              <IconChevronRight className="calendar__chevron" />
            </Button>
          </div>

          <div className="calendar__caption">
            <div className="calendar__dropdowns">
              <Select
                value={String(month)}
                onValueChange={(next) => {
                  if (next == null) return
                  setView(new Date(year, Number(next), 1))
                }}
              >
                <SelectTrigger size="sm" aria-label={monthLabel} className="calendar__month-select">
                  <SelectValue>{months[month]}</SelectValue>
                </SelectTrigger>
                <SelectContent align="center">
                  {months.map((label, index) => (
                    <SelectItem key={label} value={String(index)}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={String(year)}
                onValueChange={(next) => {
                  if (next == null) return
                  setView(new Date(Number(next), month, 1))
                }}
              >
                <SelectTrigger size="sm" aria-label={yearLabel} className="calendar__year-select">
                  <SelectValue>{String(year)}</SelectValue>
                </SelectTrigger>
                <SelectContent align="center">
                  {yearOptions.map((option) => (
                    <SelectItem key={option} value={String(option)}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="calendar__grid" role="grid" aria-label={uiLabels.calendar}>
            <div className="calendar__weekdays" role="row">
              {weekdays.map((label) => (
                <div key={label} className="calendar__weekday" role="columnheader">
                  {label}
                </div>
              ))}
            </div>
            {weeks.map((week) => (
              <div
                key={formatDateValue(week[0]!)}
                className="calendar__week"
                role="row"
              >
                {week.map((day) => {
                  const outside = day.getMonth() !== month
                  const disabled = isDisabled(day)
                  const isSelected = selected ? sameDay(day, selected) : false
                  const isToday = sameDay(day, today)
                  return (
                    <div
                      key={formatDateValue(day)}
                      className={cn(
                        "calendar__day",
                        outside && "calendar__day--outside",
                        disabled && "calendar__day--disabled",
                        isToday && "calendar__day--today",
                      )}
                      data-selected={isSelected || undefined}
                      role="gridcell"
                    >
                      <button
                        type="button"
                        className="calendar__day-button"
                        data-selected-single={isSelected || undefined}
                        disabled={disabled}
                        tabIndex={isSelected || (!selected && isToday) ? 0 : -1}
                        onClick={() => {
                          if (disabled) return
                          onSelect?.(formatDateValue(day))
                          if (day.getMonth() !== month) setView(new Date(day.getFullYear(), day.getMonth(), 1))
                        }}
                      >
                        {day.getDate()}
                      </button>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>

          <div className="calendar__footer">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                const stamp = formatDateValue(today)
                if (isDisabled(today)) {
                  setView(new Date(today.getFullYear(), today.getMonth(), 1))
                  return
                }
                onSelect?.(stamp)
                setView(new Date(today.getFullYear(), today.getMonth(), 1))
              }}
            >
              {todayLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
