import type { ComponentPropsWithoutRef, CSSProperties } from "react"
import { cn } from "../lib/cn"

export type ItemListProps = ComponentPropsWithoutRef<"ul"> & {
  /** Columns on wide screens; one on phones. */
  columns?: number
}

/** List of `ListRow`s, each in an `<li>`. */
export function ItemList({ columns, className, style, ...props }: ItemListProps) {
  return (
    <ul
      {...props}
      className={cn("kit-items", className)}
      style={columns ? ({ ...style, "--kit-cols": columns } as CSSProperties) : style}
    />
  )
}
