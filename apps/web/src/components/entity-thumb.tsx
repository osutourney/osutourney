"use client"

import { Avatar, AvatarFallback, AvatarImage, cn } from "@osutourney/ui"
import "./entity-chrome.css"

type EntityThumbProps = {
  src?: string | null
  name?: string | null
  kind?: "icon" | "avatar"
  className?: string
}

function initials(name?: string | null) {
  const trimmed = name?.trim()
  if (!trimmed) return "?"
  const parts = trimmed.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase()
  }
  return trimmed.slice(0, 2).toUpperCase()
}

/** Compact thumbnail for table leading columns (icon or avatar). */
export function EntityThumb({
  src,
  name,
  kind = "avatar",
  className,
}: EntityThumbProps) {
  const trimmed = typeof src === "string" ? src.trim() : ""
  return (
    <Avatar className={cn("entity-thumb__avatar", className)} data-kind={kind}>
      {trimmed ? (
        <AvatarImage key={trimmed} src={trimmed} alt={name ?? ""} />
      ) : null}
      <AvatarFallback className="entity-thumb__avatar-fallback">
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  )
}