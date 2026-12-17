import type { PortalBlockStyleDto } from "@osutourney/contracts"
import type { CSSProperties } from "react"

function asLength(value: string | number | undefined, fallback = "0"): string {
  if (value === undefined) return fallback
  return String(value)
}

function spacingBox(
  box?: { top?: string | number; right?: string | number; bottom?: string | number; left?: string | number },
  all?: string | number,
): string | undefined {
  if (all !== undefined) return String(all)
  if (!box) return undefined
  return `${asLength(box.top)} ${asLength(box.right)} ${asLength(box.bottom)} ${asLength(box.left)}`
}

const SHADOW: Record<string, string> = {
  none: "none",
  sm: "var(--shadow-sm)",
  md: "var(--shadow-md)",
  lg: "0 20px 50px oklch(0.2 0.02 218 / 18%)",
}

/** Map portal block style DTO → React CSSProperties (no arbitrary CSS strings). */
export function styleToCss(style?: Partial<PortalBlockStyleDto> | null): CSSProperties {
  if (!style) return {}
  const css: CSSProperties = {}
  const margin = spacingBox(style.margin, style.marginAll)
  const padding = spacingBox(style.padding, style.paddingAll)
  if (margin) css.margin = margin
  if (padding) css.padding = padding
  if (style.width) css.width = style.width
  if (style.height) css.height = style.height
  if (style.maxWidth) css.maxWidth = style.maxWidth
  if (style.minHeight) css.minHeight = style.minHeight
  if (style.fontFamily) css.fontFamily = style.fontFamily
  if (style.fontSize) css.fontSize = style.fontSize
  if (style.fontWeight !== undefined) css.fontWeight = style.fontWeight
  if (style.fontStyle) css.fontStyle = style.fontStyle
  if (style.lineHeight) css.lineHeight = style.lineHeight
  if (style.letterSpacing) css.letterSpacing = style.letterSpacing
  if (style.textAlign) css.textAlign = style.textAlign
  if (style.color) css.color = style.color
  if (style.backgroundColor) css.backgroundColor = style.backgroundColor
  if (style.backgroundImage) css.backgroundImage = `url(${style.backgroundImage})`
  if (style.borderRadius) {
    css.borderRadius = style.borderRadius
  } else if (style.borderRadiusCorners) {
    const corners = style.borderRadiusCorners
    css.borderRadius = `${asLength(corners.topLeft)} ${asLength(corners.topRight)} ${asLength(corners.bottomRight)} ${asLength(corners.bottomLeft)}`
  }
  if (style.borderWidth) css.borderWidth = style.borderWidth
  if (style.borderColor) css.borderColor = style.borderColor
  if (style.borderWidth) css.borderStyle = "solid"
  if (style.opacity !== undefined) css.opacity = style.opacity
  if (style.boxShadow) css.boxShadow = SHADOW[style.boxShadow] ?? style.boxShadow
  if (style.position) css.position = style.position
  if (style.top !== undefined) css.top = style.top
  if (style.right !== undefined) css.right = style.right
  if (style.bottom !== undefined) css.bottom = style.bottom
  if (style.left !== undefined) css.left = style.left
  if (style.overflow) css.overflow = style.overflow
  if (style.zIndex !== undefined) css.zIndex = style.zIndex
  if (style.align === "center") css.marginInline = "auto"
  if (style.align === "right") css.marginLeft = "auto"
  if (style.justify) {
    css.display = "flex"
    css.justifyContent =
      style.justify === "start"
        ? "flex-start"
        : style.justify === "end"
          ? "flex-end"
          : style.justify
  }
  return css
}

/** Merge base style with optional breakpoint / state overlays (shallow). */
export function mergePortalStyles(
  base?: PortalBlockStyleDto | null,
  ...overlays: Array<Partial<PortalBlockStyleDto> | null | undefined>
): PortalBlockStyleDto {
  let next: PortalBlockStyleDto = { ...(base ?? {}) }
  for (const overlay of overlays) {
    if (!overlay) continue
    next = { ...next, ...overlay }
  }
  return next
}

/** Serialize React CSSProperties to a declaration list (for scoped `<style>` tags). */
export function cssPropsToDeclaration(style: CSSProperties): string {
  return Object.entries(style)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => {
      const prop = key.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`)
      return `${prop}:${String(value)}`
    })
    .join(";")
}

export const PORTAL_BREAKPOINT_TABLET_MAX = 768
export const PORTAL_BREAKPOINT_MOBILE_MAX = 480

/** Desktop-first media CSS for tablet/mobile style overlays. */
export function portalBreakpointCss(
  scopeSelector: string,
  styleByBreakpoint?: {
    tablet?: Partial<PortalBlockStyleDto> | null
    mobile?: Partial<PortalBlockStyleDto> | null
  } | null,
): string {
  if (!styleByBreakpoint) return ""
  const rules: string[] = []
  if (styleByBreakpoint.tablet) {
    const decl = cssPropsToDeclaration(styleToCss(styleByBreakpoint.tablet))
    if (decl) {
      rules.push(
        `@media (max-width:${PORTAL_BREAKPOINT_TABLET_MAX}px){${scopeSelector}{${decl}}}`,
      )
    }
  }
  if (styleByBreakpoint.mobile) {
    const decl = cssPropsToDeclaration(styleToCss(styleByBreakpoint.mobile))
    if (decl) {
      rules.push(
        `@media (max-width:${PORTAL_BREAKPOINT_MOBILE_MAX}px){${scopeSelector}{${decl}}}`,
      )
    }
  }
  return rules.join("")
}
