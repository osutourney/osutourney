import { describe, expect, it } from "vitest"
import { UNSCHEDULED, groupByDate } from "./group-by-date"

type Item = { id: string; at: string | null }

describe("groupByDate", () => {
  it("groups by day in order and puts unscheduled rows last", () => {
    const rows: Item[] = [
      { id: "none", at: null },
      { id: "b", at: "2026-03-02T10:00:00Z" },
      { id: "a1", at: "2026-03-01T10:00:00Z" },
      { id: "a2", at: "2026-03-01T18:00:00Z" },
    ]
    const groups = groupByDate(rows, (row) => row.at, "UTC")
    expect(groups.map((group) => group.key)).toEqual(["2026-03-01", "2026-03-02", UNSCHEDULED])
    expect(groups[0]?.rows.map((row) => row.id)).toEqual(["a1", "a2"])
    expect(groups[2]?.date).toBeNull()
  })

  it("treats an invalid date as unscheduled", () => {
    const groups = groupByDate([{ id: "x", at: "nope" }], (row) => row.at, "UTC")
    expect(groups[0]?.key).toBe(UNSCHEDULED)
  })
})
