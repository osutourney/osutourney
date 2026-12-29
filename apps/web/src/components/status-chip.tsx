"use client"

import {
  statusLabelKey,
  statusToneFor,
  type StatusKind,
  type StatusTone,
} from '@osutourney/contracts/status-tone';
import { Badge, cn } from "@osutourney/ui"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

export { statusToneFor, type StatusKind, type StatusTone }

const TONE_CLASS: Record<StatusTone, string> = {
  muted: "status-chip__muted",
  info: "status-chip__info",
  success: "status-chip__success",
  warning: "status-chip__warning",
  danger: "status-chip__danger",
  neutral: "status-chip__neutral",
}

/** A status in the site language; unknown ones as they are. */
export function statusText(t: (key: string) => string, kind: StatusKind, status: string): string {
  const key = statusLabelKey(kind, status) ?? statusLabelKey("generic", status)
  return key ? t(key) : status
}

export function StatusChip({
  kind = "generic",
  status,
  label,
  className,
}: {
  kind?: StatusKind
  status?: string | null
  label?: string
  className?: string
}) {
  const { t } = useSiteI18n()
  const value = status?.trim()
  if (!value) return null
  const tone = statusToneFor(kind, value)
  return (
    <Badge variant="outline" className={cn(TONE_CLASS[tone], className)}>
      {label ?? statusText(t, kind, value)}
    </Badge>
  )
}
