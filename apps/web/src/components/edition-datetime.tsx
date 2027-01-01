"use client"

import { cn } from "@osutourney/ui"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  detectDeviceTimezone,
  formatInTimezone,
} from "@/lib/tournament-timezone"

type DateInput = string | Date | null | undefined

/**
 * Wall-clock time in the edition/tournament zone. Hover (title) shows the same
 * instant in the viewer's local zone so staff do not confuse the two clocks.
 */
function isoOf(value: unknown) {
  if (value instanceof Date) return value.toISOString()
  return typeof value === "string" ? value : undefined
}

export function EditionDateTime({
  value,
  timezone,
  options,
  fallback = "—",
  className,
  showZone = false,
}: {
  value: DateInput
  timezone: string
  options?: Intl.DateTimeFormatOptions
  fallback?: string
  className?: string
  /** Append the edition IANA zone after the formatted value. */
  showZone?: boolean
}) {
  const { t, lng } = useSiteI18n()
  if (!value) return <span className={className}>{fallback}</span>

  const zone = timezone || "UTC"
  const fmt = options ?? { dateStyle: "medium" as const, timeStyle: "short" as const }
  const editionLabel = formatInTimezone(value, zone, fmt, lng)
  if (!editionLabel) return <span className={className}>{fallback}</span>

  const localZone = detectDeviceTimezone()
  const localLabel = formatInTimezone(value, localZone, fmt, lng)
  const title =
    localZone !== zone && localLabel
      ? t("dashboard:timezone.localHover", { time: localLabel, zone: localZone })
      : undefined

  const iso = isoOf(value)

  return (
    <time
      dateTime={iso}
      title={title}
      className={cn("edition-datetime", className)}
    >
      {editionLabel}
      {showZone ? ` · ${zone}` : null}
    </time>
  )
}
