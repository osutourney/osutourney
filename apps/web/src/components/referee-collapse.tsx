"use client"

import { Collapsible, CollapsibleContent, CollapsibleTrigger, cn } from "@osutourney/ui"
import { IconChevronDown } from "@tabler/icons-react"
import { useState, type ReactNode } from "react"

/** Disclosure block with a clear chevron affordance (not a plain title). */
export function RefereeCollapse({
  title,
  hint,
  defaultOpen = false,
  open: openProp,
  onOpenChange,
  children,
  className,
}: {
  title: ReactNode
  hint?: ReactNode
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: ReactNode
  className?: string
}) {
  const [uncontrolled, setUncontrolled] = useState(defaultOpen)
  const open = openProp ?? uncontrolled
  const setOpen = onOpenChange ?? setUncontrolled

  return (
    <div className={cn("referee-collapse", className)}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className="referee-collapse__trigger" type="button">
          <span className="referee-collapse__titles">
            <span className="referee-collapse__title">{title}</span>
            {hint ? <span className="referee-collapse__hint">{hint}</span> : null}
          </span>
          <IconChevronDown
            size={18}
            aria-hidden
            className={cn("referee-collapse__chevron", open && "referee-collapse__chevron--open")}
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="referee-collapse__content">{children}</CollapsibleContent>
      </Collapsible>
    </div>
  )
}
