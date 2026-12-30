import { describe, expect, it } from "vitest"
import { formatStarRange } from "@/lib/star-summary"

describe("formatStarRange", () => {
  it("shows a dash without a summary or ratings", () => {
    expect(formatStarRange(undefined)).toBe("—")
    expect(formatStarRange({ min: null, max: null })).toBe("—")
  })

  it("formats min and max with two decimals", () => {
    expect(formatStarRange({ min: 4.1, max: 6.8 })).toBe("4.10 – 6.80")
  })
})
