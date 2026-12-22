"use client"

import { statusToneFor, type StatusKind, type StatusTone } from "@osutourney/contracts"
import { Badge, cn } from "@osutourney/ui"

export { statusToneFor, type StatusKind, type StatusTone }

const TONE_CLASS: Record<StatusTone, string> = {
  muted: "status-chip__muted",
  info: "status-chip__info",
  success: "status-chip__success",
  warning: "status-chip__warning",
  danger: "status-chip__danger",
  neutral: "status-chip__neutral",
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
  const value = status?.trim()
  if (!value) return null
  const tone = statusToneFor(kind, value)
  return (
    <Badge variant="outline" className={cn(TONE_CLASS[tone], className)}>
      {label ?? value}
    </Badge>
  )
}
