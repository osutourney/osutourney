import { describe, expect, it } from "vitest"
import { hintHost } from "./enable"

const element = (name: string) => ({ name }) as unknown as Element
const inside = (ancestors: Record<string, Element>) => ({
  closest: (selector: string) => ancestors[selector] ?? null,
}) as unknown as Element

describe("hintHost", () => {
  const body = element("body")

  it("stays out of the transformed popup, in its portal", () => {
    const portal = element("portal")
    expect(hintHost(inside({ "[data-base-ui-portal]": portal, "[role=dialog]": element("popup") }), body)).toBe(portal)
  })

  it("stays inside a native dialog, which is in the top layer", () => {
    const dialog = element("dialog")
    expect(hintHost(inside({ dialog, "[data-base-ui-portal]": element("portal") }), body)).toBe(dialog)
  })

  it("falls back to the body", () => {
    expect(hintHost(inside({ "[role=dialog]": element("popup") }), body)).toBe(body)
  })
})
