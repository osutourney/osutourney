import * as React from "react"
import type { ReactNode } from "react"
import { cn } from "../lib/cn"
import { useUiLabels } from "../lib/ui-labels"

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
  children,
  className,
}: {
  children?: ReactNode
  className?: string
}) {
  const uiLabels = useUiLabels()
  const label = children === undefined ? uiLabels.loading : children
  return (
    <div className={cn("loading-state", className)} aria-busy>
      <Spinner />
      {label != null && label !== false ? (
        <span className="loading-state__label">{label}</span>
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
