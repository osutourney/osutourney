import type { ComponentProps } from "react"
import { cn } from "../lib/cn"

export type DividerProps = ComponentProps<"hr"> & {
  orientation?: "horizontal" | "vertical"
}

export function Divider({
  className,
  orientation = "horizontal",
  ...props
}: DividerProps) {
  return (
    <hr
      className={cn(
        "kit-divider",
        orientation === "vertical" && "kit-divider--vertical",
        className,
      )}
      {...props}
    />
  )
}
