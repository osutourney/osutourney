/** JS mirror of CSS custom properties for non-DOM consumers (e.g. React Native later). */

export const colorTokens = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "success",
  "success-foreground",
  "warning",
  "warning-foreground",
  "border",
  "input",
  "ring",
  "sidebar",
  "sidebar-foreground",
  "sidebar-primary",
  "sidebar-primary-foreground",
  "sidebar-accent",
  "sidebar-accent-foreground",
  "sidebar-border",
  "sidebar-ring",
] as const

export const spaceTokens = [
  "space-1",
  "space-2",
  "space-3",
  "space-4",
  "space-5",
  "space-6",
  "space-8",
  "space-10",
  "space-12",
] as const

export const radiusTokens = [
  "radius",
  "radius-sm",
  "radius-md",
  "radius-lg",
  "radius-xl",
  "radius-2xl",
] as const

export const textTokens = [
  "text-xs",
  "text-sm",
  "text-base",
  "text-lg",
  "text-xl",
  "text-2xl",
] as const

export type ColorToken = (typeof colorTokens)[number]
export type SpaceToken = (typeof spaceTokens)[number]
export type RadiusToken = (typeof radiusTokens)[number]
export type TextToken = (typeof textTokens)[number]

/** CSS var reference, e.g. `var(--primary)`. */
export function cssVar(name: string): string {
  return `var(--${name})`
}
