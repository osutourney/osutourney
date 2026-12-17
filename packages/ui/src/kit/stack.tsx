import type { ComponentPropsWithoutRef, CSSProperties, ElementType } from "react"
import { cn } from "../lib/cn"

export type StackSpacing = "tight" | "loose" | "flush"
export type StackPad = boolean | "sm"

export type StackProps = Omit<ComponentPropsWithoutRef<"div">, "style" | "className"> & {
  as?: ElementType
  row?: boolean
  wrap?: boolean
  center?: boolean
  between?: boolean
  end?: boolean
  stretch?: boolean
  full?: boolean
  spacing?: StackSpacing
  pad?: StackPad
  gap?: string
  padding?: string
  className?: string
  style?: CSSProperties
}

function padModifier(pad: StackPad | undefined) {
  if (pad === "sm") return "kit-stack--pad-sm"
  return pad ? "kit-stack--pad" : undefined
}

export function Stack({
  as: Comp = "div",
  row,
  wrap,
  center,
  between,
  end,
  stretch,
  full,
  spacing,
  pad,
  gap,
  padding,
  className,
  style,
  ...props
}: StackProps) {
  const kitStyle = {
    ...style,
    ...(gap ? { "--kit-gap": gap } : null),
    ...(padding ? { "--kit-pad": padding } : null),
  } as CSSProperties

  return (
    <Comp
      {...props}
      className={cn(
        "kit-stack",
        {
          "kit-stack--row": row,
          "kit-stack--wrap": wrap,
          "kit-stack--center": center,
          "kit-stack--between": between,
          "kit-stack--end": end,
          "kit-stack--stretch": stretch,
          "kit-stack--full": full,
        },
        spacing && `kit-stack--${spacing}`,
        padModifier(pad),
        className,
      )}
      style={kitStyle}
    />
  )
}
