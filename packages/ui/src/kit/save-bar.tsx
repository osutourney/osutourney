"use client"

import { Button } from "../components/button"
import { cn } from "../lib/cn"

export type SaveBarProps = {
  /** Show the bar only while there are unsaved changes. */
  dirty: boolean
  saving?: boolean
  disabled?: boolean
  onSave: () => void
  onDiscard: () => void
  labels: {
    message: string
    save: string
    discard: string
  }
  className?: string
}

/**
 * One save action per screen: a floating bar that appears when something changed.
 * Replaces the Save / Clear buttons under every card.
 */
export function SaveBar({ dirty, saving, disabled, onSave, onDiscard, labels, className }: SaveBarProps) {
  if (!dirty && !saving) return null
  return (
    <div role="region" aria-live="polite" aria-label={labels.message} className={cn("save-bar", className)}>
      <span className="save-bar__dot" aria-hidden />
      <span className="save-bar__message">{labels.message}</span>
      <div className="save-bar__actions">
        <Button variant="ghost" size="sm" disabled={saving} onClick={onDiscard}>
          {labels.discard}
        </Button>
        <Button size="sm" loading={saving} disabled={disabled} onClick={onSave}>
          {labels.save}
        </Button>
      </div>
    </div>
  )
}
