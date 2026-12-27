import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { cn } from "../lib/cn"

export type MediaCardProps = Omit<ComponentPropsWithoutRef<"article">, "title"> & {
  title: ReactNode
  subtitle?: ReactNode
  image?: string | null
  /** The whole card opens it. */
  href?: string
  /** Over the picture. */
  badge?: ReactNode
  layout?: "vertical" | "horizontal"
  children?: ReactNode
}

/** A page to open, with its picture: a tournament, a team, a news item. */
export function MediaCard({
  title, subtitle, image, href, badge, layout = "vertical", className, children, ...props
}: MediaCardProps) {
  return (
    <article {...props} className={cn("kit-media-card", `kit-media-card--${layout}`, className)}>
      <div className="kit-media-card__media">
        {image ? <img src={image} alt="" loading="lazy" decoding="async" /> : null}
        {badge ? <span className="badge badge--default kit-media-card__badge">{badge}</span> : null}
      </div>
      <div className="kit-media-card__body">
        <span className="kit-media-card__title">
          {href ? <a className="kit-stretched-link" href={href}>{title}</a> : title}
        </span>
        {subtitle ? <span className="kit-media-card__sub">{subtitle}</span> : null}
        {children ? <div className="kit-media-card__content">{children}</div> : null}
      </div>
    </article>
  )
}
