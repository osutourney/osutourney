"use client"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  CountryFlag,
  Stack,
  Text,
  Toolbar,
  cn,
} from "@osutourney/ui"
import type { ReactNode } from "react"
import { StatusChip } from "@/components/status-chip"
import "./roster-card.css"

type Stat = { label: string; value: ReactNode }

/**
 * Compact roster card used by Players and Teams dashboard grids.
 */
export function RosterCard({
  coverUrl,
  avatarUrl,
  title,
  subtitle,
  country,
  status,
  statusKind = "player",
  stats,
  meta,
  actions,
  className,
  onClick,
  compact = false,
}: {
  coverUrl?: string | null
  avatarUrl?: string | null
  title: string
  subtitle?: ReactNode
  country?: string | null
  status?: string | null
  statusKind?: "player" | "team" | "screening"
  stats?: Stat[]
  meta?: ReactNode
  actions?: ReactNode
  className?: string
  onClick?: () => void
  /** Tighter art + denser layout for screening queues. */
  compact?: boolean
}) {
  const initials = title.slice(0, 2).toUpperCase() || "?"
  return (
    <article
      className={cn(
        "roster-card",
        compact && "roster-card--compact",
        onClick && "roster-card--clickable",
        className,
      )}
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
      <div className="roster-card__art">
        {coverUrl ? (
          <img src={coverUrl} alt="" className="roster-card__cover" loading="lazy" />
        ) : (
          <div className="roster-card__cover roster-card__cover--empty" />
        )}
        <div className="roster-card__shade" />
      </div>

      <div className="roster-card__identity">
        <Avatar className="roster-card__avatar">
          {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
        <div className="roster-card__headline">
          <div className="roster-card__title-row">
            {country ? <CountryFlag code={country} name={country} size={20} /> : null}
            <Text className="roster-card__title">{title}</Text>
          </div>
          {subtitle ? <div className="roster-card__subtitle">{subtitle}</div> : null}
        </div>
        {status ? <StatusChip kind={statusKind} status={status} /> : null}
      </div>

      {stats && stats.length > 0 ? (
        <div className="roster-card__stats">
          {stats.map((stat) => (
            <div key={stat.label} className="roster-card__stat">
              <span className="roster-card__stat-label">{stat.label}</span>
              <span className="roster-card__stat-value">{stat.value}</span>
            </div>
          ))}
        </div>
      ) : null}

      {meta ? <div className="roster-card__meta">{meta}</div> : null}

      {actions ? (
        <div className="roster-card__actions" onClick={(event) => event.stopPropagation()}>
          {actions}
        </div>
      ) : null}
    </article>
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
