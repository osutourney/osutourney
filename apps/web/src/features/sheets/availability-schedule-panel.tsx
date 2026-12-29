"use client"

import { toEntityId } from "@/lib/public-id"
import {
  Button,
  Combobox,
  LoadingState,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react"
import {
  deleteAvailabilityDayOverride,
  getMyAvailability,
  getMyAvailabilityCalendar,
  putMyAvailability,
  upsertAvailabilityDayOverride,
} from "@/features/sheets/api"
import { useNotify } from "@/components/notify/toast"
import { AvailabilityHourGrid } from "@/components/availability-hour-grid"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord } from "@/lib/format-record"
import { listIanaTimezones } from "@/lib/tournament-timezone"
import { AvailabilityWeekNav, isPastAvailabilityColumn } from "@/components/availability-week-nav"
import {
  DISPLAY_DAYS,
  dayLabels,
  addDays,
  aggregateCellsToHourly,
  cellKey,
  dayOfWeekFromDateKey,
  hourlyBitmapFromSlots,
  normalizeAvailabilityRow,
  parseCellKey,
  rangeCellKeys,
  slotsFromHourlyBitmap,
  startOfWeekKey,
  statusAtHour,
  todayKey,
  weekdayLabel,
  weeklyFromDayBitmaps,
  weeklyToDayBitmaps,
  type AvailabilityStatus,
  type TimedSlot,
  type WeeklyAvailabilitySlot,
} from "@/lib/availability-grid"

type WeeklyBitmap = Record<number, Record<number, AvailabilityStatus>>
type CellAnchor = { columnKey: string; hour: number }

export function AvailabilitySchedulePanel({ editionId }: { editionId?: string }) {
  const notify = useNotify()
  const { t, lng } = useSiteI18n()
  const weekdays = useMemo(() => dayLabels(lng), [lng])
  const { user } = useAuth()
  const [timezone, setTimezone] = useState(() => {
    const preferred = asRecord(user?.profile)?.timezone
    if (typeof preferred === "string" && preferred.trim()) return preferred.trim()
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  })
  /** Timezone the saved hours are in; the picker only changes it once the week is saved. */
  const [savedTimezone, setSavedTimezone] = useState<string | undefined>()
  const [availabilityId, setAvailabilityId] = useState<string | undefined>()
  const [weekly, setWeekly] = useState<WeeklyAvailabilitySlot[]>([])
  const [weeklyBitmap, setWeeklyBitmap] = useState<WeeklyBitmap>(() =>
    weeklyToDayBitmaps([]),
  )
  const [dateOverrides, setDateOverrides] = useState<Record<string, TimedSlot[]>>(
    {},
  )
  const [calendarCells, setCalendarCells] = useState<Map<string, AvailabilityStatus>>(
    () => new Map(),
  )
  const [from, setFrom] = useState(() => startOfWeekKey(todayKey(timezone)))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState<"calendar" | "weekly">("calendar")
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [anchor, setAnchor] = useState<CellAnchor | null>(null)
  const selectingRef = useRef(false)
  const dragOriginRef = useRef<CellAnchor | null>(null)
  const lastPointerTypeRef = useRef("mouse")
  const initialLoadDoneRef = useRef(false)

  const to = useMemo(() => addDays(from, 6), [from])
  const days = useMemo(() => {
    const out: string[] = []
    for (let i = 0; i < 7; i++) out.push(addDays(from, i))
    return out
  }, [from])
  const timezoneOptions = useMemo(
    () => [...new Set([timezone, ...listIanaTimezones()])],
    [timezone],
  )

  const clearSelection = useCallback(() => {
    setSelected(new Set())
    setAnchor(null)
  }, [])

  const load = useCallback(async () => {
    if (!initialLoadDoneRef.current) setLoading(true)
    try {
      const [avail, cal] = await Promise.all([
        getMyAvailability(editionId),
        getMyAvailabilityCalendar({
          ...(editionId ? { edition_id: editionId } : {}),
          from,
          to,
          viewTimezone: timezone,
        }),
      ])
      const normalized = normalizeAvailabilityRow(avail)
      setAvailabilityId(normalized.id)
      const saved = normalized.id ? normalized.timezone : undefined
      setSavedTimezone(saved)
      // Only when it opens: later loads would undo the timezone being picked.
      if (saved && !initialLoadDoneRef.current) setTimezone(saved)
      setWeekly(normalized.weekly)
      setWeeklyBitmap(weeklyToDayBitmaps(normalized.weekly))
      setDateOverrides(normalized.dateOverrides)
      const cells = (cal?.cells ?? []).map((cell) => ({
        viewKey: cell.viewKey,
        status: cell.status as AvailabilityStatus,
      }))
      setCalendarCells(aggregateCellsToHourly(cells))
      initialLoadDoneRef.current = true
    } catch (e) {
      notify.error(e)
    } finally {
      setLoading(false)
    }
  }, [editionId, from, notify, timezone, to])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    clearSelection()
  }, [tab, from, clearSelection])

  useEffect(() => {
    function endSelect() {
      selectingRef.current = false
      dragOriginRef.current = null
    }
    window.addEventListener("pointerup", endSelect)
    window.addEventListener("pointercancel", endSelect)
    return () => {
      window.removeEventListener("pointerup", endSelect)
      window.removeEventListener("pointercancel", endSelect)
    }
  }, [])

  async function saveWeeklyBitmap(next: WeeklyBitmap) {
    const prevWeekly = weekly
    const prevBitmap = weeklyBitmap
    const nextWeekly = weeklyFromDayBitmaps(next)
    setWeekly(nextWeekly)
    setWeeklyBitmap(next)
    setSaving(true)
    try {
      const saved = await putMyAvailability({
        ...(editionId ? { edition_id: toEntityId(editionId) } : {}),
        timezone,
        weekly: nextWeekly,
      })
      const normalized = normalizeAvailabilityRow(saved)
      setAvailabilityId(normalized.id ?? availabilityId)
      setWeekly(normalized.weekly)
      setWeeklyBitmap(weeklyToDayBitmaps(normalized.weekly))
      setSavedTimezone(timezone)
      notify.success(t("dashboard:availability.weeklySaved"))
      void load()
    } catch (e) {
      setWeekly(prevWeekly)
      setWeeklyBitmap(prevBitmap)
      notify.error(e)
    } finally {
      setSaving(false)
    }
  }

  function overrideSlotsForDate(dateKey: string): TimedSlot[] {
    if (dateOverrides[dateKey]) return dateOverrides[dateKey]!
    const dayOfWeek = dayOfWeekFromDateKey(dateKey)
    return weekly
      .filter((slot) => slot.dayOfWeek === dayOfWeek)
      .map((slot) => ({
        startTime: slot.startTime,
        endTime: slot.endTime,
        status: slot.status,
      }))
  }

  async function applySelectedStatus(status: AvailabilityStatus) {
    if (selected.size === 0) return
    const keys = [...selected]
    clearSelection()

    if (tab === "weekly") {
      const next: WeeklyBitmap = { ...weeklyBitmap }
      for (const key of keys) {
        const { columnKey, hour } = parseCellKey(key)
        const dayOfWeek = Number(columnKey)
        next[dayOfWeek] = {
          ...(next[dayOfWeek] ?? hourlyBitmapFromSlots([])),
          [hour]: status,
        }
      }
      await saveWeeklyBitmap(next)
      return
    }

    // The hours of a day are stored in the saved timezone, not in the one on screen.
    if (!availabilityId || savedTimezone !== timezone) {
      notify.error(t("dashboard:availability.saveWeeklyFirst"))
      return
    }

    const byDate = new Map<string, number[]>()
    for (const key of keys) {
      const { columnKey, hour } = parseCellKey(key)
      const hours = byDate.get(columnKey) ?? []
      hours.push(hour)
      byDate.set(columnKey, hours)
    }

    const prevOverrides = dateOverrides
    const prevCells = calendarCells
    const payloads: Array<{ dateKey: string; nextSlots: TimedSlot[]; keep: boolean }> = []
    const nextOverrides = { ...dateOverrides }
    const nextCells = new Map(calendarCells)

    for (const [dateKey, hours] of byDate) {
      const baseSlots =
        dateOverrides[dateKey] ??
        weekly
          .filter((slot) => slot.dayOfWeek === dayOfWeekFromDateKey(dateKey))
          .map((slot) => ({
            startTime: slot.startTime,
            endTime: slot.endTime,
            status: slot.status,
          }))
      const bitmap = hourlyBitmapFromSlots(baseSlots)
      for (const hour of hours) {
        bitmap[hour] = status
        nextCells.set(cellKey(dateKey, hour), status)
      }
      const nextSlots = slotsFromHourlyBitmap(bitmap).filter(
        (slot) => slot.status !== "unavailable",
      )
      // Without the exception, a day off would go back to the hours of its week.
      const keep =
        nextSlots.length > 0 ||
        weekly.some((slot) => slot.dayOfWeek === dayOfWeekFromDateKey(dateKey))
      payloads.push({ dateKey, nextSlots, keep })
      if (keep) nextOverrides[dateKey] = nextSlots
      else delete nextOverrides[dateKey]
    }

    setDateOverrides(nextOverrides)
    setCalendarCells(nextCells)
    setSaving(true)
    try {
      for (const { dateKey, nextSlots, keep } of payloads) {
        if (keep) {
          await upsertAvailabilityDayOverride(availabilityId, dateKey, nextSlots)
        } else {
          await deleteAvailabilityDayOverride(availabilityId, dateKey)
        }
      }
      notify.success(t("dashboard:availability.overridesSaved"))
      void load()
    } catch (e) {
      setDateOverrides(prevOverrides)
      setCalendarCells(prevCells)
      notify.error(e)
    } finally {
      setSaving(false)
    }
  }

  function handleCellPointerDown(
    columnKeys: string[],
    columnKey: string,
    hour: number,
    event: PointerEvent<HTMLButtonElement>,
  ) {
    lastPointerTypeRef.current = event.pointerType
    if (event.pointerType !== "mouse") return
    selectingRef.current = true
    const origin = { columnKey, hour }
    dragOriginRef.current = origin
    if (event.shiftKey && anchor) {
      setSelected(new Set(rangeCellKeys(columnKeys, anchor, origin)))
    } else {
      setSelected(new Set([cellKey(columnKey, hour)]))
      setAnchor(origin)
    }
  }

  function handleCellPointerEnter(
    columnKeys: string[],
    columnKey: string,
    hour: number,
  ) {
    if (!selectingRef.current || !dragOriginRef.current) return
    const current = { columnKey, hour }
    if (
      dragOriginRef.current.columnKey === current.columnKey &&
      dragOriginRef.current.hour === current.hour
    ) {
      return
    }
    setSelected(new Set(rangeCellKeys(columnKeys, dragOriginRef.current, current)))
  }

  function handleCellClick(columnKey: string, hour: number) {
    if (lastPointerTypeRef.current === "mouse") return
    const key = cellKey(columnKey, hour)
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
    setAnchor({ columnKey, hour })
  }

  const weeklyColumns = DISPLAY_DAYS.map((day, idx) => ({
    key: String(day),
    label: weekdays[idx]!,
  }))
  const calendarColumns = days.map((day) => ({
    key: day,
    label: weekdayLabel(day, lng),
  }))
  const weeklyColumnKeys = weeklyColumns.map((c) => c.key)
  const calendarColumnKeys = calendarColumns.map((c) => c.key)

  if (loading) return <LoadingState>{t("dashboard:availability.loading")}</LoadingState>

  const selectedLabel = t("dashboard:availability.selectedCells")

  return (
    <Stack spacing="loose">
      <Toolbar>
        <Combobox
          strict
          value={timezone}
          onValueChange={setTimezone}
          options={timezoneOptions}
          placeholder={t("dashboard:availability.timezone")}
          aria-label={t("dashboard:availability.timezone")}
        />
        <Text muted>{t("dashboard:availability.timezoneHint")}</Text>
        <Button
          size="sm"
          variant="outline"
          disabled={saving}
          onClick={() => saveWeeklyBitmap(weeklyBitmap)}
        >
          {t("dashboard:availability.saveWeekly")}
        </Button>
      </Toolbar>

      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (value === "calendar" || value === "weekly") setTab(value)
        }}
      >
        <TabsList>
          <TabsTrigger value="weekly">{t("dashboard:availability.weekly")}</TabsTrigger>
          <TabsTrigger value="calendar">{t("dashboard:availability.calendar")}</TabsTrigger>
        </TabsList>

        <TabsContent value="weekly">
          <AvailabilityHourGrid
            columns={weeklyColumns}
            disabled={saving}
            statusAt={(columnKey, hour) =>
              weeklyBitmap[Number(columnKey)]?.[hour] ?? "unavailable"
            }
            isSelected={(columnKey, hour) => selected.has(cellKey(columnKey, hour))}
            onCellPointerDown={(columnKey, hour, event) =>
              handleCellPointerDown(weeklyColumnKeys, columnKey, hour, event)
            }
            onCellPointerEnter={(columnKey, hour) =>
              handleCellPointerEnter(weeklyColumnKeys, columnKey, hour)
            }
            onCellClick={(columnKey, hour) => handleCellClick(columnKey, hour)}
          />
        </TabsContent>

        <TabsContent value="calendar">
          <Stack spacing="loose">
            <AvailabilityWeekNav
              from={from}
              to={to}
              timeZone={timezone}
              onFromChange={setFrom}
            />
            <AvailabilityHourGrid
              columns={calendarColumns}
              disabled={saving}
              statusAt={(columnKey, hour) => {
                const cell = calendarCells.get(`${columnKey}-${hour}`)
                if (cell) return cell
                return statusAtHour(overrideSlotsForDate(columnKey), hour)
              }}
              isSelected={(columnKey, hour) => selected.has(cellKey(columnKey, hour))}
              isCellDisabled={(columnKey) => isPastAvailabilityColumn(columnKey, timezone)}
              onCellPointerDown={(columnKey, hour, event) =>
                handleCellPointerDown(calendarColumnKeys, columnKey, hour, event)
              }
              onCellPointerEnter={(columnKey, hour) =>
                handleCellPointerEnter(calendarColumnKeys, columnKey, hour)
              }
              onCellClick={(columnKey, hour) => handleCellClick(columnKey, hour)}
            />
          </Stack>
        </TabsContent>
      </Tabs>

      {selected.size > 0 ? (
        <div className="availability-grid__status-bar">
          <Text muted>
            {selected.size} {selectedLabel}
          </Text>
          <Button size="sm" onClick={() => applySelectedStatus("available")}>
            {t("dashboard:availability.available")}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => applySelectedStatus("negotiable")}
          >
            {t("dashboard:availability.negotiable")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => applySelectedStatus("unavailable")}
          >
            {t("dashboard:availability.off")}
          </Button>
          <Button size="sm" variant="ghost" onClick={clearSelection}>
            {t("dashboard:availability.clear")}
          </Button>
        </div>
      ) : (
        <div className="availability-grid__legend">
          <span className="availability-grid__swatch availability-grid__swatch--available" />
          {t("dashboard:availability.available")}
          <span className="availability-grid__swatch availability-grid__swatch--negotiable" />
          {t("dashboard:availability.negotiable")}
          <span className="availability-grid__swatch availability-grid__swatch--unavailable" />
          {t("dashboard:availability.off")}
          <span className="availability-grid__hint">{t("dashboard:availability.legendHint")}</span>
        </div>
      )}

      <Text muted>
        {weekly.length} {t("dashboard:availability.weeklySlots")}
        {Object.keys(dateOverrides).length
          ? ` · ${Object.keys(dateOverrides).length} ${t("dashboard:availability.dateOverrides")}`
          : ""}
      </Text>
    </Stack>
  )
}
