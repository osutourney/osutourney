import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { cn } from "../lib/cn"

export type NavLinksProps = ComponentPropsWithoutRef<"nav"> & { variant?: "tabs" | "pills" | "list" }

/** Links between the views of a page. For content that changes in place use `Tabs`. */
export function NavLinks({ variant = "tabs", className, ...props }: NavLinksProps) {
  return <nav {...props} className={cn("kit-nav-links", `kit-nav-links--${variant}`, className)} />
}

export type NavLinkProps = ComponentPropsWithoutRef<"a"> & { current?: boolean; icon?: ReactNode; badge?: ReactNode }

export function NavLink({ current, icon, badge, className, children, ...props }: NavLinkProps) {
  return (
    <a {...props} aria-current={current ? "page" : undefined} className={cn("kit-nav-links__item", className)}>
      {icon}
      {children}
      {badge ? <span className="kit-nav-links__badge">{badge}</span> : null}
    </a>
  )
}
