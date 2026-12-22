export type AvailabilityStatus = "available" | "negotiable" | "unavailable"

export type TimedSlot = {
  startTime: string
  endTime: string
  status: AvailabilityStatus
}

export type WeeklyAvailabilitySlot = TimedSlot & {
  dayOfWeek: number
  status: "available" | "negotiable"
}

/** Mon→Sun display order (JS getUTCDay: 0=Sun). */
export const DISPLAY_DAYS = [1, 2, 3, 4, 5, 6, 0] as const

export function dayLabels(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" })
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, index) => format.format(new Date(Date.UTC(2024, 0, 1 + index))))
}

export function pad2(n: number) {
  return String(n).padStart(2, "0")
}

export function hourCoversSlot(hour: number, slot: TimedSlot): boolean {
  const hourStart = `${pad2(hour)}:00`
  const hourEnd = `${pad2(hour + 1)}:00`
  return slot.startTime < hourEnd && slot.endTime > hourStart
}

export function statusAtHour(slots: TimedSlot[], hour: number): AvailabilityStatus {
  for (const slot of slots) {
    if (!hourCoversSlot(hour, slot)) continue
    return slot.status
  }
  return "unavailable"
}

export function hourlyBitmapFromSlots(
  slots: TimedSlot[],
): Record<number, AvailabilityStatus> {
  const map: Record<number, AvailabilityStatus> = {}
  for (let h = 0; h < 24; h++) map[h] = "unavailable"
  for (const slot of slots) {
    for (let h = 0; h < 24; h++) {
      if (hourCoversSlot(h, slot)) map[h] = slot.status
    }
  }
  return map
}

export function slotsFromHourlyBitmap(
  hours: Record<number, AvailabilityStatus>,
): TimedSlot[] {
  const out: TimedSlot[] = []
  let start: number | null = null
  let status: AvailabilityStatus | null = null

  const flush = (endHour: number) => {
    if (start == null || !status || status === "unavailable") return
    out.push({
      startTime: `${pad2(start)}:00`,
      endTime: `${pad2(endHour)}:00`,
      status,
    })
    start = null
    status = null
  }

  for (let h = 0; h < 24; h++) {
    const value = hours[h] ?? "unavailable"
    const active = value !== "unavailable" ? value : null
    if (active === status && start != null) continue
    flush(h)
    if (active) {
      start = h
      status = active
    }
  }
  flush(24)
  return out.filter((slot) => slot.endTime > slot.startTime)
}

export function weeklyFromDayBitmaps(
  byDay: Record<number, Record<number, AvailabilityStatus>>,
): WeeklyAvailabilitySlot[] {
  const out: WeeklyAvailabilitySlot[] = []
  for (const dayOfWeek of [0, 1, 2, 3, 4, 5, 6]) {
    for (const slot of slotsFromHourlyBitmap(byDay[dayOfWeek] ?? {})) {
      if (slot.status === "available" || slot.status === "negotiable") {
        out.push({ ...slot, dayOfWeek, status: slot.status })
      }
    }
  }
  return out
}

export function weeklyToDayBitmaps(
  weekly: Array<{
    dayOfWeek: number
    startTime: string
    endTime: string
    status: string
  }>,
): Record<number, Record<number, AvailabilityStatus>> {
  const byDay: Record<number, Record<number, AvailabilityStatus>> = {
    0: {},
    1: {},
    2: {},
    3: {},
    4: {},
    5: {},
    6: {},
  }
  for (let d = 0; d <= 6; d++) {
    byDay[d] = hourlyBitmapFromSlots(
      weekly
        .filter((s) => s.dayOfWeek === d)
        .map((s) => ({
          startTime: s.startTime,
          endTime: s.endTime,
          status: s.status as AvailabilityStatus,
        })),
    )
  }
  return byDay
}

export function cycleStatus(current: AvailabilityStatus): AvailabilityStatus {
  if (current === "unavailable") return "available"
  if (current === "available") return "negotiable"
  return "unavailable"
}

export function addDays(dateKey: string, days: number): string {
  const [y = 1970, m = 1, d = 1] = dateKey.split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`
}

export function todayKey(timeZone = "UTC"): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date())
  const get = (t: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === t)?.value ?? "01"
  return `${get("year")}-${get("month")}-${get("day")}`
}

/** True when `dateKey` (`YYYY-MM-DD`) is strictly before `todayKey`. */
export function isPastDateKey(dateKey: string, timeZone = "UTC"): boolean {
  return dateKey < todayKey(timeZone)
}

/** Monday of the UTC week that contains `dateKey`. */
export function startOfWeekKey(dateKey: string): string {
  const [y = 1970, m = 1, d = 1] = dateKey.split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const day = dt.getUTCDay()
  const mondayOffset = day === 0 ? -6 : 1 - day
  dt.setUTCDate(dt.getUTCDate() + mondayOffset)
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`
}

/** First day of the month for `year`/`month` (0-based), as `YYYY-MM-DD`. */
export function monthStartKey(year: number, monthIndex: number): string {
  return `${year}-${pad2(monthIndex + 1)}-01`
}

export function weekdayLabel(dateKey: string, locale: string): string {
  const [y = 1970, m = 1, d = 1] = dateKey.split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(dt)
}

export function dayOfWeekFromDateKey(dateKey: string): number {
  const [y = 1970, m = 1, d = 1] = dateKey.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function cellKey(columnKey: string, hour: number) {
  return `${columnKey}|${hour}`
}

export function parseCellKey(key: string): { columnKey: string; hour: number } {
  const sep = key.lastIndexOf("|")
  return {
    columnKey: key.slice(0, sep),
    hour: Number(key.slice(sep + 1)),
  }
}

export function rangeCellKeys(
  columnKeys: string[],
  from: { columnKey: string; hour: number },
  to: { columnKey: string; hour: number },
): string[] {
  const c1 = columnKeys.indexOf(from.columnKey)
  const c2 = columnKeys.indexOf(to.columnKey)
  if (c1 < 0 || c2 < 0) return [cellKey(to.columnKey, to.hour)]
  const colMin = Math.min(c1, c2)
  const colMax = Math.max(c1, c2)
  const hourMin = Math.min(from.hour, to.hour)
  const hourMax = Math.max(from.hour, to.hour)
  const keys: string[] = []
  for (let c = colMin; c <= colMax; c++) {
    const col = columnKeys[c]!
    for (let h = hourMin; h <= hourMax; h++) keys.push(cellKey(col, h))
  }
  return keys
}

export function aggregateCellsToHourly(
  cells: Array<{ viewKey: string; status: AvailabilityStatus }>,
): Map<string, AvailabilityStatus> {
  const map = new Map<string, AvailabilityStatus>()
  const rank: Record<AvailabilityStatus, number> = {
    unavailable: 0,
    negotiable: 1,
    available: 2,
  }
  for (const cell of cells) {
    const day = cell.viewKey.slice(0, 10)
    const hour = Number(cell.viewKey.slice(11, 13))
    if (!Number.isFinite(hour)) continue
    const key = `${day}-${hour}`
    const existing = map.get(key)
    if (!existing || rank[cell.status] > rank[existing]) map.set(key, cell.status)
  }
  return map
}

/** Normalize Nest `getMine` array / weekly row into editor shape. */
export function normalizeAvailabilityRow(data: unknown): {
  id?: string
  timezone: string
  weekly: WeeklyAvailabilitySlot[]
  dateOverrides: Record<string, TimedSlot[]>
} {
  const row = Array.isArray(data) ? data[0] : data
  if (!row || typeof row !== "object") {
    return { timezone: "UTC", weekly: [], dateOverrides: {} }
  }
  const record = row as Record<string, unknown>
  const recurrence =
    record.recurrence && typeof record.recurrence === "object"
      ? (record.recurrence as Record<string, unknown>)
      : {}
  const weeklyRaw = Array.isArray(recurrence.weekly)
    ? recurrence.weekly
    : Array.isArray(record.weekly)
      ? record.weekly
      : []
  const overridesRaw =
    recurrence.dateOverrides && typeof recurrence.dateOverrides === "object"
      ? (recurrence.dateOverrides as Record<string, unknown>)
      : {}
  const dateOverrides: Record<string, TimedSlot[]> = {}
  for (const [date, slots] of Object.entries(overridesRaw)) {
    if (!Array.isArray(slots)) continue
    dateOverrides[date] = slots.map((slot) => {
      const s = slot as Record<string, unknown>
      return {
        startTime: String(s.startTime ?? "00:00"),
        endTime: String(s.endTime ?? "01:00"),
        status: (s.status as AvailabilityStatus) ?? "available",
      }
    })
  }
  return {
    id: record.id ? String(record.id) : undefined,
    timezone: String(record.timezone ?? "UTC"),
    weekly: weeklyRaw as WeeklyAvailabilitySlot[],
    dateOverrides,
  }
}
