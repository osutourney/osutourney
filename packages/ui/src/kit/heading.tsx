import type { ComponentPropsWithoutRef, ElementType } from "react"
import { cn } from "../lib/cn"

export type HeadingLevel = 1 | 2 | 3 | 4

export type HeadingProps = Omit<ComponentPropsWithoutRef<"h2">, "className"> & {
  as?: ElementType
  level?: HeadingLevel
  display?: boolean
  muted?: boolean
  className?: string
}

export function Heading({
  as,
  level = 2,
  display,
  muted,
  className,
  ...props
}: HeadingProps) {
  const Comp = as ?? (`h${level}` as ElementType)
  return (
    <Comp
      {...props}
      className={cn(
        "kit-heading",
        `kit-heading--${level}`,
        display && "kit-heading--display",
        muted && "kit-heading--muted",
        className,
      )}
    />
  )
}
