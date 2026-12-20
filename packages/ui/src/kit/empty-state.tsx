import { IconInbox } from "@tabler/icons-react"
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode } from "react"
import { cn } from "../lib/cn"

export type EmptyStateProps = Omit<
  ComponentPropsWithoutRef<"div">,
  "title" | "style" | "className"
> & {
  icon?: ReactNode
  title?: ReactNode
  description?: ReactNode
  compact?: boolean
  padding?: string
  className?: string
  style?: CSSProperties
}

export function EmptyState({
  icon,
  title,
  description,
  compact,
  padding,
  children,
  className,
  style,
  ...props
}: EmptyStateProps) {
  return (
    <div
      {...props}
      className={cn("kit-empty", compact && "kit-empty--compact", className)}
      style={{ ...style, ...(padding ? { "--kit-pad": padding } : null) } as CSSProperties}
    >
      {icon !== null && (icon || !compact) ? (
        <span className="kit-empty__icon" aria-hidden>
          {icon ?? <IconInbox size={28} />}
        </span>
      ) : null}
      {title != null ? <p className="kit-empty__title">{title}</p> : null}
      {description != null ? <p className="kit-empty__body">{description}</p> : null}
      {children}
    </div>
  )
}
