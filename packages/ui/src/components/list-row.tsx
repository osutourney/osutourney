"use client"

import type { ReactNode } from "react"
import { cn } from "../lib/cn"

/**
 * One compact list entry: lead + title + inline meta on one row,
 * status and menu/actions on the right. Shared between web dashboard and desktop app.
 */
export function ListRow({
  lead,
  title,
  caption,
  meta,
  status,
  menu,
  variant = "default",
  className,
}: {
  lead?: ReactNode
  title: ReactNode
  /** Small text next to the title, e.g. country, event label, or seed. */
  caption?: ReactNode
  /** Inline facts (chips / short text) on the same row. */
  meta?: ReactNode
  status?: ReactNode
  menu?: ReactNode
  /** `staff` is a lighter roster row (avatar + identity only). */
  variant?: "default" | "staff"
  className?: string
}) {
  return (
    <article className={cn("list-row", variant === "staff" && "list-row--staff", className)}>
      <div className="list-row__head">
        {lead ? <span className="list-row__lead">{lead}</span> : null}
        <div className="list-row__identity">
          <span className="list-row__title">{title}</span>
          {caption ? <span className="list-row__caption">{caption}</span> : null}
        </div>
        {meta ? <div className="list-row__meta">{meta}</div> : null}
        <span className="list-row__aside">
          {status}
          {menu}
        </span>
      </div>
    </article>
  )
}
