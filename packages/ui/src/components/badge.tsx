"use client"

import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cn, type ClassValue } from "../lib/cn"

const VARIANT_CLASS = {
  default: "badge--default",
  secondary: "badge--secondary",
  destructive: "badge--destructive",
  outline: "badge--outline",
  ghost: "badge--ghost",
} as const

export type BadgeVariant = keyof typeof VARIANT_CLASS

export function badgeVariants({
  variant = "default",
  className,
}: {
  variant?: BadgeVariant | null
  className?: ClassValue
} = {}) {
  return cn("badge", VARIANT_CLASS[variant ?? "default"], className)
}

export function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & { variant?: BadgeVariant }) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: badgeVariants({ variant, className }),
      },
      props,
    ),
    render,
    state: { slot: "badge", variant },
  })
}
