import type { ComponentPropsWithoutRef, ReactNode } from "react"
import { cn } from "../lib/cn"

export type FactsProps = ComponentPropsWithoutRef<"dl"> & {
  /** `row` puts them one after the other, `list` one per line. */
  layout?: "row" | "list"
}

/** Label and value pairs about one thing. */
export function Facts({ layout = "row", className, ...props }: FactsProps) {
  return <dl {...props} className={cn("kit-facts", `kit-facts--${layout}`, className)} />
}

export type FactProps = ComponentPropsWithoutRef<"div"> & { label: ReactNode; icon?: ReactNode }

export function Fact({ label, icon, className, children, ...props }: FactProps) {
  return (
    <div {...props} className={cn("kit-facts__item", className)}>
      <dt className="kit-facts__label">
        {icon}
        {label}
      </dt>
      <dd className="kit-facts__value">{children}</dd>
    </div>
  )
}
