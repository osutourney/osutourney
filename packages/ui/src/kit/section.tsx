"use client"

import { IconChevronDown } from "@tabler/icons-react"
import { useId, useState, type ReactNode } from "react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../components/collapsible"
import { cn } from "../lib/cn"
import { FieldHint } from "./field-hint"

export type SectionProps = {
  title: string
  /** Explanation in the "?" next to the title (never a paragraph under it). */
  hint?: ReactNode
  /** Small chip on the right of the title (e.g. "Defaults"). */
  badge?: ReactNode
  /** Controls on the right of the header (e.g. a reset button). */
  actions?: ReactNode
  /** Folds the body; advanced sections start closed. */
  collapsible?: boolean
  defaultOpen?: boolean
  /** Controlled open state (e.g. open the block that holds a validation error). */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** No surface: a divider-separated block for use inside dialogs and other cards. */
  flat?: boolean
  /** Destructive look (danger zone). */
  tone?: "default" | "danger"
  className?: string
  children: ReactNode
}

/** Settings block: uppercase title with chevron, optional "?" and a compact body. */
export function Section({
  title,
  hint,
  badge,
  actions,
  collapsible,
  defaultOpen = true,
  open: openProp,
  onOpenChange,
  flat,
  tone = "default",
  className,
  children,
}: SectionProps) {
  const [openState, setOpenState] = useState(defaultOpen)
  const open = openProp ?? openState
  const setOpen = (next: boolean) => {
    setOpenState(next)
    onOpenChange?.(next)
  }
  const headingId = useId()
  const classes = cn("section", flat && "section--flat", tone === "danger" && "section--danger", className)

  const heading = (
    <span className="section__title" id={headingId}>
      {collapsible ? <IconChevronDown size={14} stroke={2.25} className="section__chevron" aria-hidden /> : null}
      {title}
    </span>
  )

  const extras = (
    <>
      <FieldHint label={title}>{hint}</FieldHint>
      {badge ? <span className="section__badge">{badge}</span> : null}
      {actions ? <span className="section__actions">{actions}</span> : null}
    </>
  )

  if (!collapsible) {
    return (
      <section className={classes} aria-labelledby={headingId}>
        <header className="section__head">
          {heading}
          {extras}
        </header>
        <div className="section__body">{children}</div>
      </section>
    )
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen} render={<section className={classes} aria-labelledby={headingId} />}>
      <header className="section__head">
        <CollapsibleTrigger className="section__toggle">{heading}</CollapsibleTrigger>
        {extras}
      </header>
      <CollapsibleContent className="section__body">{children}</CollapsibleContent>
    </Collapsible>
  )
}
