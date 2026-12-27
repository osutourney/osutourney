import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { cn } from "../lib/cn"

/** Moments in order: a schedule, a path, what happened. */
export function Timeline({ className, ...props }: ComponentPropsWithoutRef<"ol">) {
  return <ol {...props} className={cn("kit-timeline", className)} />
}

export type TimelineItemProps = Omit<ComponentPropsWithoutRef<"li">, "title"> & {
  title: ReactNode
  time?: ReactNode
  icon?: ReactNode
  status?: "todo" | "current" | "done" | "error"
}

export function TimelineItem({ title, time, icon, status = "todo", className, children, ...props }: TimelineItemProps) {
  return (
    <li
      {...props}
      aria-current={status === "current" ? "step" : undefined}
      className={cn("kit-timeline__item", `kit-timeline__item--${status}`, className)}
    >
      <span className="kit-timeline__marker" aria-hidden>{icon}</span>
      <div className="kit-timeline__body">
        <span className="kit-timeline__title">{title}</span>
        {time ? <span className="kit-timeline__time">{time}</span> : null}
        {children ? <div className="kit-timeline__content">{children}</div> : null}
      </div>
    </li>
  )
}
