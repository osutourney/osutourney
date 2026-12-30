"use client"

import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { useState } from "react"
import { cn, type ClassValue } from "../lib/cn"

const VARIANT_CLASS = {
  default: "btn--default",
  outline: "btn--outline",
  secondary: "btn--secondary",
  ghost: "btn--ghost",
  destructive: "btn--destructive",
  link: "btn--link",
} as const

const SIZE_CLASS = {
  default: "",
  xs: "btn--xs",
  sm: "btn--sm",
  lg: "btn--lg",
  icon: "btn--icon",
  "icon-xs": "btn--icon-xs",
  "icon-sm": "btn--icon-sm",
  "icon-lg": "btn--icon-lg",
} as const

export type ButtonVariant = keyof typeof VARIANT_CLASS
export type ButtonSize = keyof typeof SIZE_CLASS
export type IconButtonSize = Extract<ButtonSize, `icon${string}`>

type ButtonOptions = {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Use the existing `.btn--block` modifier. */
  block?: boolean
  /** A request is in flight: shows a spinner, blocks clicks and sets `aria-busy`. Also automatic when `onClick` returns a promise. */
  loading?: boolean
}

export type ButtonProps = ButtonPrimitive.Props & ButtonOptions

export function buttonVariants({
  variant = "default",
  size = "default",
  block,
  className,
}: {
  variant?: ButtonVariant | null
  size?: ButtonSize | null
  block?: boolean
  className?: ClassValue
} = {}) {
  return cn(
    "btn",
    VARIANT_CLASS[variant ?? "default"],
    SIZE_CLASS[size ?? "default"],
    block && "btn--block",
    className,
  )
}

export function Button({
  className,
  variant = "default",
  size = "default",
  block,
  loading,
  disabled,
  children,
  onClick,
  nativeButton,
  render,
  ...props
}: ButtonProps) {
  // Base UI requires nativeButton=false when `render` swaps the host (e.g. Next <Link>).
  const resolvedNativeButton =
    nativeButton ?? (render != null ? false : undefined)

  // A handler that returns its promise gets the loading state for free.
  const [running, setRunning] = useState(false)
  const busy = Boolean(loading) || running

  const handleClick: ButtonPrimitive.Props["onClick"] = (event) => {
    const result: unknown = onClick?.(event)
    if (!(result instanceof Promise)) return
    setRunning(true)
    void result.finally(() => setRunning(false))
  }

  return (
    <ButtonPrimitive
      data-slot="button"
      className={buttonVariants({
        variant,
        size,
        block,
        className: cn(busy && "btn--loading", className as ClassValue),
      })}
      nativeButton={resolvedNativeButton}
      render={render}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onClick={handleClick}
      {...props}
    >
      {busy ? <span className="btn__spinner" aria-hidden /> : null}
      <span className="btn__label">{children}</span>
    </ButtonPrimitive>
  )
}

export type IconButtonProps = Omit<ButtonProps, "size" | "aria-label"> & {
  variant?: ButtonVariant
  /** Icon-only sizes only; prevents text-oriented button sizing. */
  size?: IconButtonSize
  block?: boolean
  /** Required because an icon-only button has no visible text label. */
  "aria-label": string
  /** The label also shows on hover and focus; `false` where something else already names it. */
  tooltip?: boolean
}

/** Icon-only button: always an icon size, always labelled; `enableFeedback()` shows the label as a tooltip. */
export function IconButton({
  size = "icon-sm",
  block,
  tooltip = true,
  ...props
}: IconButtonProps) {
  return <Button title={tooltip ? props["aria-label"] : undefined} size={size} block={block} {...props} />
}
