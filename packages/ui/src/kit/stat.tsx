import type { ComponentPropsWithoutRef, CSSProperties, ReactNode } from "react"
import { cn } from "../lib/cn"

export type StatSize = "sm" | "lg"

export type StatProps = Omit<
  ComponentPropsWithoutRef<"div">,
  "style" | "className" | "children"
> & {
  label?: ReactNode
  value: ReactNode
  row?: boolean
  center?: boolean
  size?: StatSize
  accentColor?: string
  className?: string
  style?: CSSProperties
}

export function Stat({
  label,
  value,
  row,
  center,
  size,
  accentColor,
  className,
  style,
  ...props
}: StatProps) {
  return (
    <div
      {...props}
      className={cn(
        "kit-stat",
        row && "kit-stat--row",
        center && "kit-stat--center",
        size && `kit-stat--${size}`,
        className,
      )}
      style={
        {
          ...style,
          ...(accentColor ? { "--kit-accent": accentColor } : null),
        } as CSSProperties
      }
    >
      {label != null ? <span className="kit-stat__label">{label}</span> : null}
      <span className="kit-stat__value">{value}</span>
    </div>
  )
}
