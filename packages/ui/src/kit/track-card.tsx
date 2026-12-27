import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { cn } from "../lib/cn"

export type TrackCardProps = Omit<ComponentPropsWithoutRef<"article">, "title"> & {
  title: ReactNode
  artist?: ReactNode
  /** One more line: the difficulty, the album… */
  subtitle?: ReactNode
  image?: string | null
  href?: string
  /** Over the cover: the slot of a map. */
  badge?: ReactNode
  /** The player, which each app brings. */
  player?: ReactNode
  /** Stats and buttons. */
  children?: ReactNode
}

/** A song or beatmap: cover, names, player, and its stats and buttons as children. */
export function TrackCard({
  title, artist, subtitle, image, href, badge, player, className, children, ...props
}: TrackCardProps) {
  return (
    <article {...props} className={cn("kit-track", className)}>
      <div className="kit-track__media">
        {image ? <img className="kit-track__cover" src={image} alt="" loading="lazy" decoding="async" /> : null}
        {badge ? <span className="kit-track__badge">{badge}</span> : null}
      </div>
      <div className="kit-track__body">
        <span className="kit-track__title">{href ? <a href={href}>{title}</a> : title}</span>
        {artist ? <span className="kit-track__line">{artist}</span> : null}
        {subtitle ? <span className="kit-track__line">{subtitle}</span> : null}
        {player}
        {children ? <div className="kit-track__content">{children}</div> : null}
      </div>
    </article>
  )
}
