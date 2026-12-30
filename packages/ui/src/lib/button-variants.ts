import { cn, type ClassValue } from "./cn"

/* Outside the client module so server components can style links as buttons. */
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
