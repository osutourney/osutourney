"use client"

import { IconHelpCircle } from "@tabler/icons-react"
import type { ReactNode } from "react"
import { cn } from "../lib/cn"
import { Tooltip, TooltipContent, TooltipTrigger } from "../components/tooltip"

export type IconStatProps = {
  icon: ReactNode
  value: ReactNode
  /** Accessible name of the figure (visually hidden). */
  label: string
  /** Optional "what is this" explanation shown in a "?" tooltip. */
  hint?: string
  className?: string
}

/** Icon + number (+ "?" tooltip). Render several inside <IconStatGroup>. */
export function IconStat({ icon, value, label, hint, className }: IconStatProps) {
  return (
    <div className={cn("kit-icon-stat", className)}>
      <span className="kit-icon-stat__icon" aria-hidden>
        {icon}
      </span>
      <dt className="kit-icon-stat__label">{label}</dt>
      <dd className="kit-icon-stat__value">{value}</dd>
      {hint ? (
        <Tooltip>
          <TooltipTrigger render={<span className="kit-icon-stat__hint" aria-label={hint} />}>
            <IconHelpCircle size={12} aria-hidden />
          </TooltipTrigger>
          <TooltipContent>{hint}</TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  )
}

export function IconStatGroup({ className, children }: { className?: string; children: ReactNode }) {
  return <dl className={cn("kit-icon-stat-group", className)}>{children}</dl>
}
