"use client"

import { Button, Text, Toolbar } from "@osutourney/ui"
import { useMemo, type ReactNode } from "react"
import { EntitySelect } from "@/components/entity-select"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  addDays,
  isPastDateKey,
  monthStartKey,
  startOfWeekKey,
  todayKey,
} from "@/lib/availability-grid"
import { formatDate } from "@/lib/format-date"

/** Week pager with month/year jump; never navigates before the current week. */
export function AvailabilityWeekNav({
  from,
  to,
  timeZone = "UTC",
  onFromChange,
  trailing,
}: {
  from: string
  to: string
  timeZone?: string
  onFromChange: (next: string) => void
  trailing?: ReactNode
}) {
  const { t, lng } = useSiteI18n()
  const minWeek = useMemo(() => startOfWeekKey(todayKey(timeZone)), [timeZone])
  const year = Number(from.slice(0, 4))
  const month = Number(from.slice(5, 7)) - 1
  const months = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(lng, { month: "long", timeZone: "UTC" })
    return Array.from({ length: 12 }, (_, index) => ({
      value: String(index),
      label: fmt.format(new Date(Date.UTC(2020, index, 1))),
    }))
  }, [lng])
  const yearOptions = useMemo(() => {
    const current = Number(todayKey(timeZone).slice(0, 4))
    return Array.from({ length: 8 }, (_, index) => {
      const value = String(current + index)
      return { value, label: value }
    })
  }, [timeZone])

  function setWeek(next: string) {
    const week = startOfWeekKey(next)
    onFromChange(week < minWeek ? minWeek : week)
  }

  return (
    <Toolbar className="availability-week-nav">
      <Button
        size="sm"
        variant="outline"
        disabled={from <= minWeek}
        onClick={() => setWeek(addDays(from, -7))}
      >
        {t("dashboard:availability.prevWeek")}
      </Button>
      <div className="availability-week-nav__jump">
        <EntitySelect
          size="sm"
          value={String(month)}
          aria-label={t("common.month")}
          options={months}
          onValueChange={(next) => {
            if (next == null) return
            setWeek(monthStartKey(year, Number(next)))
          }}
        />
        <EntitySelect
          size="sm"
          value={String(year)}
          aria-label={t("common.year")}
          options={yearOptions}
          onValueChange={(next) => {
            if (next == null) return
            setWeek(monthStartKey(Number(next), month))
          }}
        />
      </div>
      <Text muted className="availability-week-nav__range">
        {formatDate(from, { timeZone: "UTC", locale: lng })} – {formatDate(to, { timeZone: "UTC", locale: lng })}
      </Text>
      <Button size="sm" variant="outline" onClick={() => setWeek(addDays(from, 7))}>
        {t("dashboard:availability.nextWeek")}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setWeek(todayKey(timeZone))}>
        {t("dashboard:availability.thisWeek")}
      </Button>
      {trailing}
    </Toolbar>
  )
}

export function isPastAvailabilityColumn(columnKey: string, timeZone = "UTC"): boolean {
  // Weekly tabs use day-of-week keys ("0".."6"); only calendar date keys are blocked.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(columnKey)) return false
  return isPastDateKey(columnKey, timeZone)
}
