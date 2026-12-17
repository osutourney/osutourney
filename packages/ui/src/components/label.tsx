import type { ComponentProps } from "react"
import { cn } from "../lib/cn"

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label data-slot="label" className={cn("field__label", className)} {...props} />
}
