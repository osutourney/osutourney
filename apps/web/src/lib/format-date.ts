/**
 * Single place to format dates for display. No screen renders a raw date
 * string; everything goes through these helpers (see docs/ai/04-web-ui-i18n.md).
 */

import { isLocale, resolveLocale as resolveAppLocale } from "@osutourney/i18n"

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/

type DateInput = string | number | Date | null | undefined

/** True for ISO-8601 date or date-time strings (`2027-04-01`, `2027-04-01T10:00:00Z`). */
export function looksLikeIsoDate(value: unknown): value is string {
  return typeof value === "string" && ISO_DATE.test(value.trim())
}

function toDate(value: DateInput): Date | null {
  if (value == null || value === "") return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function resolveLocale(locale?: string): string | undefined {
  if (locale) {
    // Accept app locales (`en` / `es`) and BCP-47 tags (`en-US` → `en`).
    const base = locale.split(/[-_]/)[0]?.toLowerCase()
    if (base && isLocale(base)) return resolveAppLocale(base)
    return locale
  }
  if (typeof document !== "undefined" && document.documentElement.lang) {
    const lang = document.documentElement.lang
    const base = lang.split(/[-_]/)[0]?.toLowerCase()
    if (base && isLocale(base)) return resolveAppLocale(base)
    return lang
  }
  return undefined
}

function safeFormat(
  date: Date,
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions,
  timeZone?: string,
): string {
  try {
    return new Intl.DateTimeFormat(locale, { ...options, ...(timeZone ? { timeZone } : {}) }).format(date)
  } catch {
    // Invalid IANA timeZone — retry without it.
    return new Intl.DateTimeFormat(locale, options).format(date)
  }
}

export type FormatDateOptions = {
  locale?: string
  /** IANA zone; defaults to the browser zone. */
  timeZone?: string
  /** `long` = "April 1, 2027", `medium` (default) = "Apr 1, 2027". */
  style?: "long" | "medium" | "short"
}

/** "Apr 1, 2027"; returns `fallback` (default "—") for empty values and the raw text when unparseable. */
export function formatDate(
  value: DateInput,
  { locale, timeZone, style = "medium" }: FormatDateOptions = {},
  fallback = "—",
): string {
  if (value == null || value === "") return fallback
  const date = toDate(value)
  if (!date) return String(value)
  return safeFormat(date, resolveLocale(locale), { dateStyle: style }, timeZone)
}

/** "Apr 1, 2027, 10:30 AM" in the viewer's (or the given) zone. */
export function formatDateTime(
  value: DateInput,
  { locale, timeZone, style = "medium" }: FormatDateOptions = {},
  fallback = "—",
): string {
  if (value == null || value === "") return fallback
  const date = toDate(value)
  if (!date) return String(value)
  return safeFormat(date, resolveLocale(locale), { dateStyle: style, timeStyle: "short" }, timeZone)
}

/** Formats `value` when it is an ISO date string; otherwise returns it untouched. */
export function formatIfIsoDate(value: string, options: FormatDateOptions = {}): string {
  if (!looksLikeIsoDate(value)) return value
  const trimmed = value.trim()
  return trimmed.length <= 10 ? formatDate(trimmed, { ...options, timeZone: "UTC" }) : formatDateTime(trimmed, options)
}
