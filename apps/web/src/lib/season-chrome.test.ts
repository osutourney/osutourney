import { describe, expect, it } from "vitest"
import { seasonChromeAllowed } from "./season-chrome"

describe("seasonChromeAllowed", () => {
  it("allows platform main pages", () => {
    expect(seasonChromeAllowed("/en")).toBe(true)
    expect(seasonChromeAllowed("/es/")).toBe(true)
    expect(seasonChromeAllowed("/en/settings")).toBe(true)
    expect(seasonChromeAllowed("/en/pricing")).toBe(true)
    expect(seasonChromeAllowed("/en/my-tourneys")).toBe(true)
    expect(seasonChromeAllowed("/en/tournaments")).toBe(true)
  })

  it("blocks dashboard, public tournament/edition site, and sheets", () => {
    expect(seasonChromeAllowed("/en/dashboard/g1/tournaments/t1")).toBe(false)
    expect(
      seasonChromeAllowed("/es/dashboard/g1/tournaments/t1/editions/e1/matches"),
    ).toBe(false)
    expect(seasonChromeAllowed("/en/tournaments/t1")).toBe(false)
    expect(seasonChromeAllowed("/en/tournaments/t1/editions/e1")).toBe(false)
    expect(seasonChromeAllowed("/en/ops")).toBe(false)
    expect(seasonChromeAllowed("/en/sheets")).toBe(false)
    expect(seasonChromeAllowed("/en/sheets/abc")).toBe(false)
  })
})
