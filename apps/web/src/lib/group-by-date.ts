export type DateGroup<T> = {
  /** `YYYY-MM-DD` in the given time zone, or "unscheduled". */
  key: string
  date: Date | null
  rows: T[]
}

export const UNSCHEDULED = "unscheduled"

function dayKey(date: Date, timeZone?: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date)
}

/**
 * Groups rows by calendar day (ascending) with unscheduled rows last. Rows keep
 * their relative order inside a day, so sort by time before calling.
 */
export function groupByDate<T>(
  rows: T[],
  when: (row: T) => string | Date | null | undefined,
  timeZone?: string,
): DateGroup<T>[] {
  const groups = new Map<string, DateGroup<T>>()
  for (const row of rows) {
    const raw = when(row)
    const date = raw ? new Date(raw) : null
    const valid = date !== null && !Number.isNaN(date.getTime())
    const key = valid ? dayKey(date, timeZone) : UNSCHEDULED
    const group = groups.get(key) ?? { key, date: valid ? date : null, rows: [] }
    group.rows.push(row)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => {
    if (a.key === UNSCHEDULED) return 1
    if (b.key === UNSCHEDULED) return -1
    return a.key.localeCompare(b.key)
  })
}
