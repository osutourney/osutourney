"use client"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  CountryFlag,
  EntityCard,
  Stack,
  Toolbar,
  cn,
  type Accent,
  type EntityCardStat,
} from "@osutourney/ui"
import type { ReactNode } from "react"
import { StatusChip } from "@/components/status-chip"
import "./roster-card.css"

/**
 * Team, player and screening card of the dashboard grids.
 */
export function RosterCard({
  coverUrl,
  avatarUrl,
  title,
  subtitle,
  kicker,
  accent = "violet",
  country,
  status,
  statusKind = "player",
  stats,
  meta,
  actions,
  className,
  onClick,
  compact = false,
  children,
}: {
  coverUrl?: string | null
  avatarUrl?: string | null
  title: string
  subtitle?: ReactNode
  kicker?: ReactNode
  accent?: Accent
  country?: string | null
  status?: string | null
  statusKind?: "player" | "team" | "screening"
  stats?: EntityCardStat[]
  meta?: ReactNode
  actions?: ReactNode
  className?: string
  onClick?: () => void
  /** No picture band, for screening queues. */
  compact?: boolean
  children?: ReactNode
}) {
  const initials = title.slice(0, 2).toUpperCase() || "?"
  return (
    <EntityCard
      accent={accent}
      cover={compact ? undefined : (coverUrl ?? null)}
      media={
        <Avatar className="roster-card__avatar">
          {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
      }
      kicker={kicker}
      title={
        <span className="roster-card__title-row">
          {country ? <CountryFlag code={country} name={country} size={20} /> : null}
          {title}
        </span>
      }
      subtitle={subtitle}
      status={status ? <StatusChip kind={statusKind} status={status} /> : null}
      stats={stats}
      chips={meta}
      actions={
        actions ? (
          <div className="roster-card__actions" onClick={(event) => event.stopPropagation()}>
            {actions}
          </div>
        ) : null
      }
      className={cn(onClick && "roster-card--clickable", className)}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault()
                onClick()
              }
            }
          : undefined
      }
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      {children}
    </EntityCard>
  )
}

export function RosterCardGrid({
  children,
  compact = false,
}: {
  children: ReactNode
  compact?: boolean
}) {
  return (
    <div className={cn("roster-card-grid", compact && "roster-card-grid--compact")}>{children}</div>
  )
}

export function RosterCardChip({ children }: { children: ReactNode }) {
  return <Badge variant="secondary">{children}</Badge>
}

export function RosterCardActions({ children }: { children: ReactNode }) {
  return <Toolbar className="roster-card__toolbar">{children}</Toolbar>
}

export function RosterCardActionButton(props: React.ComponentProps<typeof Button>) {
  return <Button size="sm" variant="outline" {...props} />
}

export { Stack }
