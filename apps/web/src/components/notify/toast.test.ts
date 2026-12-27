import { describe, expect, it } from "vitest"
import { toastText } from "./toast"

describe("toastText", () => {
  it("keeps strings", () => {
    expect(toastText("Already filed")).toBe("Already filed")
  })

  it("shows the message of an Error, not its class prefix", () => {
    expect(toastText(new Error("Forbidden"))).toBe("Forbidden")
  })

  it("falls back to String() for other values", () => {
    expect(toastText(42)).toBe("42")
  })
})
