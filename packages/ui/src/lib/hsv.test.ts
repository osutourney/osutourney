import { describe, expect, it } from "vitest"
import { hexToHsv, hsvToHex } from "./hsv"

describe("hsv", () => {
  it("reads the parts of a color", () => {
    expect(hexToHsv("#ff0000")).toEqual({ h: 0, s: 1, v: 1 })
    expect(hexToHsv("#0000ff")).toEqual({ h: 240, s: 1, v: 1 })
    expect(hexToHsv("#000000")).toEqual({ h: 0, s: 0, v: 0 })
  })

  it("gives back the same color", () => {
    for (const hex of ["#22c55e", "#ff66aa", "#71717a", "#ffffff", "#18181b", "#f59e0b"]) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex)
    }
  })
})
