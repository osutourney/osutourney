import type { ComponentProps } from "react"
import { cn } from "../lib/cn"

export function Separator({
  className,
  orientation = "horizontal",
  ...props
}: ComponentProps<"div"> & { orientation?: "horizontal" | "vertical" }) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      data-slot="separator"
      className={cn(
        "separator",
        orientation === "vertical" ? "separator--vertical" : "separator--horizontal",
        className,
      )}
      {...props}
    />
  )
}
