import type { ComponentPropsWithoutRef, CSSProperties, ElementType } from "react"
import { cn } from "../lib/cn"

export type PanelVariant = "bordered" | "elevated" | "muted" | "glass"

export type PanelProps = Omit<ComponentPropsWithoutRef<"div">, "style" | "className"> & {
  as?: ElementType
  variant?: PanelVariant
  flush?: boolean
  tight?: boolean
  gap?: string
  padding?: string
  radius?: string
  accentColor?: string
  className?: string
  style?: CSSProperties
}

function PanelRoot({
  as: Comp = "div",
  variant,
  flush,
  tight,
  gap,
  padding,
  radius,
  accentColor,
  className,
  style,
  ...props
}: PanelProps) {
  const kitStyle = {
    ...style,
    ...(gap ? { "--kit-gap": gap } : null),
    ...(padding ? { "--kit-pad": padding } : null),
    ...(radius ? { "--kit-radius": radius } : null),
    ...(accentColor ? { "--kit-accent": accentColor } : null),
  } as CSSProperties

  return (
    <Comp
      {...props}
      className={cn(
        "kit-panel",
        variant && `kit-panel--${variant}`,
        {
          "kit-panel--flush": flush,
          "kit-panel--tight": tight,
        },
        className,
      )}
      style={kitStyle}
    />
  )
}

type PanelPartProps = ComponentPropsWithoutRef<"div">

function PanelHeader({ className, ...props }: PanelPartProps) {
  return <div {...props} className={cn("kit-panel__header", className)} />
}

function PanelBody({ className, ...props }: PanelPartProps) {
  return <div {...props} className={cn("kit-panel__body", className)} />
}

function PanelFooter({ className, ...props }: PanelPartProps) {
  return <div {...props} className={cn("kit-panel__footer", className)} />
}

export const Panel = Object.assign(PanelRoot, {
  Header: PanelHeader,
  Body: PanelBody,
  Footer: PanelFooter,
})

export { PanelHeader, PanelBody, PanelFooter }
