"use client"

import { IconHelpCircle } from "@tabler/icons-react"
import type { ReactNode } from "react"
import { Popover, PopoverContent, PopoverTrigger } from "../components/popover"
import { cn } from "../lib/cn"

export type FieldHintOption = {
  label: ReactNode
  description: ReactNode
}

export type FieldHintProps = {
  /** Accessible name of the "?" button (e.g. "More info about Team size"). */
  label: string
  /** Lead explanation. */
  children?: ReactNode
  /** Per-option explanations (selects, segmented controls). */
  options?: FieldHintOption[]
  className?: string
}

/**
 * The "?" next to a label: the explanation lives here instead of under the field.
 * Opens on hover (desktop) and on tap/click (touch, keyboard).
 */
export function FieldHint({ label, children, options, className }: FieldHintProps) {
  const hasOptions = Boolean(options?.length)
  if (children == null && !hasOptions) return null
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={200}
        aria-label={label}
        className={cn("field-hint", className)}
        render={<button type="button" />}
      >
        <IconHelpCircle size={15} stroke={1.75} aria-hidden />
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="field-hint__popup">
        {children != null ? <div className="field-hint__lead">{children}</div> : null}
        {hasOptions ? (
          <ul className="field-hint__options">
            {options!.map((option, index) => (
              <li key={index} className="field-hint__option">
                <span className="field-hint__option-label">{option.label}</span>
                <span className="field-hint__option-desc">{option.description}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
