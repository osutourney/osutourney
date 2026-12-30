import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { cn } from "../lib/cn"

export type Accent = "sky" | "violet" | "rose" | "amber" | "teal"

export type EntityCardStat = {
  label: string
  value: ReactNode
  icon?: ReactNode
  accent?: Accent
  /** Takes the whole row: long values such as a date. */
  wide?: boolean
}

export type EntityCardProps = Omit<ComponentPropsWithoutRef<"article">, "title"> & {
  accent?: Accent
  /** Picture behind the head; `null` paints the accent, `undefined` leaves the card without a band. */
  cover?: string | null
  /** Avatar, logo or icon of the thing. */
  media?: ReactNode
  /** Small capitals above the title: what it is or where it belongs. */
  kicker?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  status?: ReactNode
  stats?: EntityCardStat[]
  chips?: ReactNode
  actions?: ReactNode
}

/** The card of one thing of a tournament: a team, a player, a round, a pool, a person. */
export function EntityCard({
  accent = "sky", cover, media, kicker, title, subtitle, status, stats, chips, actions, className, children, ...props
}: EntityCardProps) {
  const band = cover !== undefined
  return (
    <article {...props} data-accent={accent} className={cn("entity-card", band && "entity-card--banded", className)}>
      {band ? (
        <div className="entity-card__cover" aria-hidden>
          {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : null}
        </div>
      ) : null}
      <div className="entity-card__head">
        {media ? <div className="entity-card__media">{media}</div> : null}
        <div className="entity-card__heading">
          {kicker ? <div className="entity-card__kicker">{kicker}</div> : null}
          <div className="entity-card__title">{title}</div>
          {subtitle ? <div className="entity-card__subtitle">{subtitle}</div> : null}
        </div>
        {status ? <div className="entity-card__status">{status}</div> : null}
      </div>
      {stats && stats.length > 0 ? (
        <dl className="entity-card__stats">
          {stats.map((stat) => (
            <div key={stat.label} data-accent={stat.accent ?? accent} className={cn("entity-card__stat", stat.wide && "entity-card__stat--wide")}>
              {stat.icon ? <span className="entity-card__stat-icon" aria-hidden>{stat.icon}</span> : null}
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {chips ? <div className="entity-card__chips">{chips}</div> : null}
      {children}
      {actions ? <div className="entity-card__actions">{actions}</div> : null}
    </article>
  )
}
