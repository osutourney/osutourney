"use client"

import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { useState } from "react"
import { cn, type ClassValue } from "../lib/cn"
import { buttonVariants, type ButtonSize, type ButtonVariant, type IconButtonSize } from "../lib/button-variants"

export type { ButtonSize, ButtonVariant, IconButtonSize }

type ButtonOptions = {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Use the existing `.btn--block` modifier. */
  block?: boolean
  /** A request is in flight: shows a spinner, blocks clicks and sets `aria-busy`. Also automatic when `onClick` returns a promise. */
  loading?: boolean
}

export type ButtonProps = ButtonPrimitive.Props & ButtonOptions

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
