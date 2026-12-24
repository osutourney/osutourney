import { describe, expect, it } from "vitest"
import { modValueTokens, parseModValues } from "./mod-values"

describe("mod-values", () => {
  it("reads what it writes", () => {
    const values = { EZHD: 2, EZ: 1.8 }
    expect(parseModValues(modValueTokens(values))).toEqual(values)
    expect(parseModValues([])).toEqual({})
  })

  it("rejects chips without a mod or a positive number", () => {
    for (const token of ["EZ", "EZ=", "=2", "EZ=0", "EZ=-1", "EZH=2", "8"]) expect(parseModValues([token])).toBeNull()
  })
})
