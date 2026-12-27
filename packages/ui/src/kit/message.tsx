import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { cn } from "../lib/cn"
import { EntityAvatar } from "./entity-avatar"

export type MessageProps = Omit<ComponentPropsWithoutRef<"article">, "children"> & {
  author: string
  avatar?: string | null
  /** Page of the author. */
  href?: string
  badge?: ReactNode
  time?: ReactNode
  /** `end` for those of the reader. */
  side?: "start" | "end"
  /** `plain` is a comment: no bubble. */
  variant?: "bubble" | "plain"
  children?: ReactNode
}

/** A message of a conversation or a comment. */
export function Message({
  author, avatar, href, badge, time, side = "start", variant = "bubble", className, children, ...props
}: MessageProps) {
  return (
    <article {...props} className={cn("kit-message", `kit-message--${side}`, `kit-message--${variant}`, className)}>
      <EntityAvatar name={author} src={avatar} size="sm" />
      <div className="kit-message__body">
        <header className="kit-message__head">
          {href ? <a className="kit-message__author" href={href}>{author}</a> : <strong className="kit-message__author">{author}</strong>}
          {badge ? <span className="badge badge--secondary">{badge}</span> : null}
          {time ? <span className="kit-message__time">{time}</span> : null}
        </header>
        <div className="kit-message__text">{children}</div>
      </div>
    </article>
  )
}
