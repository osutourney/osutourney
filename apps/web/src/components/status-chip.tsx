"use client"

import { Badge, cn } from "@osutourney/ui"

export type StatusKind =
  | "edition"
  | "team"
  | "player"
  | "staff"
  | "lobby"
  | "match"
  | "round"
  | "screening"
  | "division"
  | "generic"

export type StatusTone = "muted" | "info" | "success" | "warning" | "danger" | "neutral"

const TONE_CLASS: Record<StatusTone, string> = {
  muted: "status-chip__muted",
  info: "status-chip__info",
  success: "status-chip__success",
  warning: "status-chip__warning",
  danger: "status-chip__danger",
  neutral: "status-chip__neutral",
}

export function statusToneFor(kind: StatusKind, status: string): StatusTone {
  const value = status.toLowerCase()

  if (kind === "edition") {
    if (value === "draft") return "muted"
    if (value === "registrations" || value === "registration") return "info"
    if (value === "screening") return "warning"
    if (value === "assignment") return "info"
    if (value === "registrations_closed" || value === "paused") return "warning"
    if (value === "ongoing" || value === "ready" || value === "published") return "success"
    if (value === "finished" || value === "completed") return "neutral"
    if (value === "cancelled" || value === "canceled") return "danger"
  }

  if (kind === "team" || kind === "player" || kind === "staff") {
    if (value === "pending" || value === "registered") return "warning"
    if (value === "accepted" || value === "checked_in" || value === "active") return "success"
    if (value === "rejected" || value === "banned") return "danger"
    if (value === "screened") return "danger"
  }

  if (kind === "screening") {
    if (value === "pending" || value === "open") return "warning"
    if (value === "approved" || value === "accepted") return "success"
    if (value === "rejected" || value === "denied") return "danger"
    if (value === "finalized") return "neutral"
  }

  if (kind === "division") {
    if (value === "pending") return "warning"
    if (value === "running" || value === "active") return "success"
    if (value === "completed") return "neutral"
  }

  if (kind === "lobby") {
    if (value === "open" || value === "scheduled") return "success"
    if (value === "locked") return "warning"
    if (value === "closed") return "muted"
  }

  if (kind === "match") {
    if (value === "scheduled" || value === "postponed") return "info"
    if (value === "lobby_open") return "warning"
    if (value === "ongoing") return "success"
    if (value === "completed" || value === "finished") return "neutral"
    if (value === "cancelled" || value === "canceled") return "danger"
  }

  if (kind === "round") {
    if (value === "pending" || value === "ready") return "muted"
    if (value === "upcoming" || value === "scheduled") return "info"
    if (value === "ongoing") return "success"
    if (value === "finished" || value === "completed") return "neutral"
  }

  return "neutral"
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
