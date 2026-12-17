import * as React from "react"
import type { ReactNode } from "react"
import { cn } from "../lib/cn"

/** Monochrome ring — uses currentColor / opacity so theme flips stay soft. */
export function Spinner({
  className,
  size = "md",
  ...props
}: React.ComponentProps<"span"> & { size?: "sm" | "md" | "lg" }) {
  return (
    <span
      className={cn("spinner", `spinner--${size}`, className)}
      role="status"
      aria-hidden
      {...props}
    />
  )
}

export function LoadingState({
  children = "Loading…",
  className,
}: {
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cn("loading-state", className)} aria-busy>
      <Spinner />
      {children != null && children !== false ? (
        <span className="loading-state__label">{children}</span>
      ) : null}
    </div>
  )
}

export function Skeleton({
  className,
  style,
  ...props
}: React.ComponentProps<"div">) {
  return <div className={cn("skeleton", className)} style={style} aria-hidden {...props} />
}
