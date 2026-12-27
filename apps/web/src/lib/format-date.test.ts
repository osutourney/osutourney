import { describe, expect, it } from "vitest"
import { formatDate, formatDateTime, formatIfIsoDate, looksLikeIsoDate } from "./format-date"

describe("format-date", () => {
  it("detects ISO dates", () => {
    expect(looksLikeIsoDate("2027-04-01")).toBe(true)
    expect(looksLikeIsoDate("2027-04-01T10:00:00.000Z")).toBe(true)
    expect(looksLikeIsoDate("hello")).toBe(false)
    expect(looksLikeIsoDate(42)).toBe(false)
  })

  it("formats dates by locale", () => {
    expect(formatDate("2027-04-01T12:00:00Z", { locale: "en", timeZone: "UTC", style: "long" })).toBe("April 1, 2027")
    expect(formatDate("2027-04-01T12:00:00Z", { locale: "es", timeZone: "UTC", style: "long" })).toBe("1 de abril de 2027")
  })

  it("formats date and time", () => {
    const out = formatDateTime("2027-04-01T12:30:00Z", { locale: "en", timeZone: "UTC" })
    expect(out).toContain("Apr 1, 2027")
    expect(out).toMatch(/12:30/)
  })

  it("handles empty and invalid values", () => {
    expect(formatDate(null)).toBe("—")
    expect(formatDate("", {}, "n/a")).toBe("n/a")
    expect(formatDate("not a date")).toBe("not a date")
  })

  it("only rewrites ISO strings", () => {
    expect(formatIfIsoDate("plain text")).toBe("plain text")
    expect(formatIfIsoDate("2027-04-01", { locale: "en" })).toBe("Apr 1, 2027")
  })
})
