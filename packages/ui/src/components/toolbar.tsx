import type { ComponentProps } from "react"
import { cn } from "../lib/cn"

export function Toolbar({
  className,
  between,
  ...props
}: ComponentProps<"div"> & { between?: boolean }) {
  return (
    <div
      className={cn("toolbar", between && "toolbar--between", className)}
      {...props}
    />
  )
}
