import { describe, expect, it } from "vitest"
import { parseCssLength, serializeCssLength } from "./unit-field"

describe("serializeCssLength", () => {
  it("omits the px suffix and keeps other units", () => {
    expect(serializeCssLength("16", "px")).toBe("16")
    expect(serializeCssLength("1.5", "rem")).toBe("1.5rem")
    expect(serializeCssLength("50", "%")).toBe("50%")
    expect(serializeCssLength("2", "em")).toBe("2em")
  })

  it("serializes auto and rejects empty or invalid amounts", () => {
    expect(serializeCssLength("", "auto")).toBe("auto")
    expect(serializeCssLength("12", "auto")).toBe("auto")
    expect(serializeCssLength("", "px")).toBeUndefined()
    expect(serializeCssLength("  ", "rem")).toBeUndefined()
    expect(serializeCssLength("12px", "px")).toBeUndefined()
  })
})

describe("parseCssLength", () => {
  it("parses numbers, units, and auto", () => {
    expect(parseCssLength(24)).toEqual({ amount: "24", unit: "px" })
    expect(parseCssLength("16")).toEqual({ amount: "16", unit: "px" })
    expect(parseCssLength("1.25rem")).toEqual({ amount: "1.25", unit: "rem" })
    expect(parseCssLength("50%")).toEqual({ amount: "50", unit: "%" })
    expect(parseCssLength("auto")).toEqual({ amount: "", unit: "auto" })
    expect(parseCssLength(null)).toEqual({ amount: "", unit: "px" })
  })
})
