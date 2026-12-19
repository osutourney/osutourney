import type { ReactNode } from "react"
import { cn } from "../lib/cn"

/** Small neutral pill for a short fact (mode, format, rank range). */
export function FactChip({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn("kit-fact-chip", className)}>{children}</span>
}

export function FactChips({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("kit-fact-chips", className)}>{children}</div>
}
