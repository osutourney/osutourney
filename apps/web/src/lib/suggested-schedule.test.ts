import { describe, expect, it } from "vitest"
import { suggestedSchedule } from "./suggested-schedule"

describe("suggestedSchedule", () => {
  it("opens on a full hour, lasts two weeks and starts a week later", () => {
    const { opens, closes, starts } = suggestedSchedule(new Date("2027-01-01T10:20:00Z"))
    expect(opens.toISOString()).toBe("2027-01-01T12:00:00.000Z")
    expect(closes.toISOString()).toBe("2027-01-15T12:00:00.000Z")
    expect(starts.toISOString()).toBe("2027-01-22T12:00:00.000Z")
  })
})
