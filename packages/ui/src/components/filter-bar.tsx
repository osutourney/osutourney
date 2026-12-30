"use client"

import { IconFilterOff } from "@tabler/icons-react"
import type { ReactNode } from "react"
import { cn } from "../lib/cn"
import { useUiLabels } from "../lib/ui-labels"
import { IconButton } from "./button"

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
      {onReset && !resetDisabled ? (
        <IconButton type="button" variant="ghost" size="icon" aria-label={resetLabel ?? uiLabels.reset} onClick={onReset}>
          <IconFilterOff aria-hidden />
        </IconButton>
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
