import { IconArrowRight } from "@tabler/icons-react"
import type { ReactNode } from "react"
import { buttonVariants } from "../lib/button-variants"
import { cn } from "../lib/cn"

export type CardActionBarProps = {
  /** Current phase on the left. */
  phase?: ReactNode
  phaseTitle?: string
  /** Label of the visual "details" affordance on the right. */
  actionLabel: string
  className?: string
}

/**
 * Bottom bar of a link card: phase on the left, a "details" affordance on the right.
 * The affordance is a span (not a link): the whole card is the link.
 */
export function CardActionBar({ phase, phaseTitle, actionLabel, className }: CardActionBarProps) {
  return (
    <div className={cn("kit-card-action-bar", className)}>
      {phase ? (
        <span className="kit-card-action-bar__phase" title={phaseTitle}>
          <span className="kit-card-action-bar__dot" aria-hidden />
          <span className="kit-card-action-bar__phase-text">{phase}</span>
        </span>
      ) : (
        <span />
      )}
      <span className={buttonVariants({ size: "sm", className: "kit-card-action-bar__action" })}>
        <IconArrowRight size={16} aria-hidden />
        {actionLabel}
      </span>
    </div>
  )
}
