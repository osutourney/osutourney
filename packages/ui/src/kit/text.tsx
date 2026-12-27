import type { ComponentPropsWithoutRef, ElementType } from "react"
import { cn } from "../lib/cn"

export type TextProps = Omit<ComponentPropsWithoutRef<"p">, "className"> & {
  as?: ElementType
  muted?: boolean
  className?: string
}

export function Text({ as: Comp = "p", muted, className, ...props }: TextProps) {
  return (
    <Comp
      {...props}
      className={cn("kit-text", muted && "kit-text--muted", className)}
    />
  )
}
