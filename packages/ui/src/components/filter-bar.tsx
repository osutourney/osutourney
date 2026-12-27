"use client"

import type { ReactNode } from "react"
import { cn } from "../lib/cn"
import { useUiLabels } from "../lib/ui-labels"
import { Button } from "./button"

export function FilterBar({
  children,
  onReset,
  resetDisabled,
  resetLabel,
  className,
}: {
  children: ReactNode
  onReset?: () => void
  resetDisabled?: boolean
  resetLabel?: string
  className?: string
}) {
  const uiLabels = useUiLabels()
  return (
    <div className={cn("filter-bar", className)}>
      {children}
      {onReset ? (
        <Button type="button" variant="outline" onClick={onReset} disabled={resetDisabled}>
          {resetLabel ?? uiLabels.reset}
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
