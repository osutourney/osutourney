import { describe, expect, it } from "vitest"
import { compareSemver } from "./semver"

describe("compareSemver", () => {
  it("orders versions", () => {
    expect(compareSemver("0.1.0", "0.1.1")).toBe(-1)
    expect(compareSemver("0.2.0", "0.1.9")).toBe(1)
    expect(compareSemver("1.0.0", "v1.0.0")).toBe(0)
  })
})
