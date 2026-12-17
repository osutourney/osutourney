"use client"

import type { ReactNode } from "react"
import { cn } from "../lib/cn"
import { Button } from "./button"

export function FilterBar({
  children,
  onReset,
  resetDisabled,
  resetLabel = "Reset",
  className,
}: {
  children: ReactNode
  onReset?: () => void
  resetDisabled?: boolean
  resetLabel?: string
  className?: string
}) {
  return (
    <div className={cn("filter-bar", className)}>
      {children}
      {onReset ? (
        <Button type="button" variant="outline" onClick={onReset} disabled={resetDisabled}>
          {resetLabel}
        </Button>
      ) : null}
    </div>
  )
}

export function FilterField({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <div className={cn("filter-bar__field", className)}>{children}</div>
}
