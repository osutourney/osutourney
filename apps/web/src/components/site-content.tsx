import { cn, type ClassValue } from "@osutourney/ui"
import type { ReactNode } from "react"

/** Shared content width for public site pages (matches navbar). */
export const SITE_CONTENT_MAX = "site-content__site-content-max"

/** Centered page content column used across home / list / settings / profile. */
export function SiteContent({
  children,
  className,
  as: Comp = "div",
}: {
  children: ReactNode
  className?: ClassValue
  as?: "div" | "main" | "article" | "section"
}) {
  return (
    <Comp className={cn("site-content__comp", SITE_CONTENT_MAX, className)}>
      {children}
    </Comp>
  )
}