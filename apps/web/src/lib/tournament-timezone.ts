import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"
import { readTournamentSettings as readStoredTournamentSettings } from "@osutourney/contracts/stored-tournament-settings"
/** Fallback / featured zones when `Intl.supportedValuesOf` is unavailable. */
export const COMMON_TIMEZONES = [
  "UTC",
  "America/Mexico_City",
  "America/Bogota",
  "America/Lima",
  "America/Santiago",
  "America/Argentina/Buenos_Aires",
  "America/Sao_Paulo",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/Madrid",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Asia/Tokyo",
  "Asia/Shanghai",
  "Asia/Seoul",
  "Australia/Sydney",
] as const

let cachedIanaTimezones: string[] | null = null

/** Full IANA timezone list for pickers (settings, editions, availability). */
export function listIanaTimezones(): string[] {
  if (cachedIanaTimezones) return cachedIanaTimezones
  let supported: string[] = []
  try {
    if (typeof Intl !== "undefined" && "supportedValuesOf" in Intl) {
      supported = Intl.supportedValuesOf("timeZone")
    }
  } catch {
    supported = []
  }
  cachedIanaTimezones = [...new Set(["UTC", ...COMMON_TIMEZONES, ...supported])].sort((a, b) =>
    a.localeCompare(b),
  )
  return cachedIanaTimezones
}

export function detectDeviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  } catch {
    return "UTC"
  }
}

/** Format an ISO/Date value in a fixed IANA timezone (tournament/edition clock). */
export function formatInTimezone(
  value: string | Date | null | undefined,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = {
    dateStyle: "medium",
    timeStyle: "short",
  },
  locale = "en",
): string {
  if (!value) return ""
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: timeZone || "UTC" }).format(date)
  } catch {
    return date.toISOString()
  }
}

/**
 * datetime-local value representing `iso` as wall-clock time in `timeZone`.
 * Uses en-CA parts so the result is `YYYY-MM-DDTHH:mm`.
 */
export function toTimezoneInputValue(
  value: string | Date | null | undefined,
  timeZone: string,
): string {
  if (!value) return ""
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date)
    const get = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value ?? ""
    return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`
  } catch {
    return date.toISOString().slice(0, 16)
  }
}

/**
 * Parse a datetime-local string as wall-clock time in `timeZone` → UTC ISO.
 * Avoids treating the browser's local zone as the tournament clock.
 */
export function fromTimezoneInputValue(
  localValue: string,
  timeZone: string,
): string | null {
  const trimmed = localValue.trim()
  if (!trimmed) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(trimmed)
  if (!match) {
    const fallback = new Date(trimmed)
    return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString()
  }
  const y = Number(match[1])
  const mo = Number(match[2])
  const d = Number(match[3])
  const h = Number(match[4])
  const mi = Number(match[5])
  const utcGuess = Date.UTC(y, mo - 1, d, h, mi, 0, 0)

  const getOffsetMs = (instant: number) => {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: timeZone || "UTC",
        timeZoneName: "shortOffset",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(instant))
      const raw = parts.find((part) => part.type === "timeZoneName")?.value ?? "GMT"
      const offsetMatch = /GMT([+-])(\d{1,2})(?::?(\d{2}))?/.exec(raw)
      if (!offsetMatch) return 0
      const sign = offsetMatch[1] === "-" ? -1 : 1
      const hours = Number(offsetMatch[2] || 0)
      const minutes = Number(offsetMatch[3] || 0)
      return sign * (hours * 60 + minutes) * 60_000
    } catch {
      return 0
    }
  }

  // First pass with guessed UTC, then correct for the zone offset at that instant.
  const offset = getOffsetMs(utcGuess)
  const corrected = utcGuess - offset
  const refinedOffset = getOffsetMs(corrected)
  return new Date(utcGuess - refinedOffset).toISOString()
}

/**
 * Tournament timezone from General settings is the source of truth for the calendar.
 * A stale `edition.settings.timezone` must not override it (that caused wall-clock
 * times entered in Mexico City to be stored as UTC and close registration early).
 */
export function resolveTournamentTimezone(
  tournamentSettings: unknown,
  editionSettings?: unknown,
): string {
  const edition = readStoredEditionSettings(editionSettings)
  const tournament = readStoredTournamentSettings(tournamentSettings)
  const fromTournament = typeof tournament.timezone === "string" ? tournament.timezone.trim() : ""
  const fromEdition = typeof edition.timezone === "string" ? edition.timezone.trim() : ""
  return fromTournament || fromEdition || "UTC"
}

/** {@link toTimezoneInputValue} for a stored value of unknown shape. */
export function toTimezoneInput(value: unknown, timeZone: string): string {
  if (value == null) return ""
  return toTimezoneInputValue(value instanceof Date ? value : String(value), timeZone)
}
