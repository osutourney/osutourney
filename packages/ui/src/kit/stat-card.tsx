import { IconTrendingDown, IconTrendingUp } from "@tabler/icons-react"
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode } from "react"
import { cn } from "../lib/cn"

export type StatCardProps = Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  label: ReactNode
  value: ReactNode
  /** Under the value: a unit, a change… */
  hint?: ReactNode
  icon?: ReactNode
  /** Colors `hint`, with an arrow. */
  trend?: "up" | "down"
  /** Makes the card a link. */
  href?: string
}

/** A figure in its own tile. Put several in a `StatGrid`. */
export function StatCard({ label, value, hint, icon, trend, href, className, ...props }: StatCardProps) {
  const Trend = trend === "up" ? IconTrendingUp : IconTrendingDown
  return (
    <div {...props} className={cn("kit-stat-card", href && "kit-stat-card--link", className)}>
      {icon ? <span className="kit-stat-card__icon">{icon}</span> : null}
      <span className="kit-stat-card__label">
        {href ? <a className="kit-stretched-link" href={href}>{label}</a> : label}
      </span>
      <span className="kit-stat-card__value">{value}</span>
      {hint ? (
        <span className={cn("kit-stat-card__hint", trend && `kit-stat-card__hint--${trend}`)}>
          {trend ? <Trend className="icon icon--sm" aria-hidden /> : null}
          {hint}
        </span>
      ) : null}
    </div>
  )
}

export type StatGridProps = ComponentPropsWithoutRef<"div"> & {
  /** Fixed number of columns on wide screens; as many as fit without it. */
  columns?: number
}

export function StatGrid({ columns, className, style, ...props }: StatGridProps) {
  return (
    <div
      {...props}
      className={cn("kit-stat-grid", columns && "kit-stat-grid--fixed", className)}
      style={columns ? ({ ...style, "--kit-cols": columns } as CSSProperties) : style}
    />
  )
}
