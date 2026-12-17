import { describe, expect, it } from "vitest"
import {
  cssPropsToDeclaration,
  PORTAL_BREAKPOINT_MOBILE_MAX,
  PORTAL_BREAKPOINT_TABLET_MAX,
  portalBreakpointCss,
} from "@osutourney/portal"

describe("portalBreakpointCss", () => {
  it("emits desktop-first media rules for tablet and mobile overlays", () => {
    const css = portalBreakpointCss('[data-portal-block="pb-1"]', {
      tablet: { width: "100%" },
      mobile: { fontSize: "14px" },
    })
    expect(css).toContain(
      `@media (max-width:${PORTAL_BREAKPOINT_TABLET_MAX}px){[data-portal-block="pb-1"]{width:100%}}`,
    )
    expect(css).toContain(
      `@media (max-width:${PORTAL_BREAKPOINT_MOBILE_MAX}px){[data-portal-block="pb-1"]{font-size:14px}}`,
    )
  })

  it("returns empty when overlays are missing", () => {
    expect(portalBreakpointCss(".x", null)).toBe("")
    expect(portalBreakpointCss(".x", {})).toBe("")
  })
})

describe("cssPropsToDeclaration", () => {
  it("kebab-cases React style keys", () => {
    expect(cssPropsToDeclaration({ backgroundColor: "red", fontSize: "16px" })).toBe(
      "background-color:red;font-size:16px",
    )
  })
})
