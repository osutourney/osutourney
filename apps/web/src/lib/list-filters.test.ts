import { describe, expect, it } from "vitest"
import { UNASSIGNED, filterByDivision, filterByText, optionValues } from "./list-filters"

const rows = [
  { id: 1, name: "Alpha", division_id: 10, status: "active" },
  { id: 2, name: "Beta", division_id: null, status: "forming" },
  { id: 3, name: "Gamma", division_id: 10, status: "active" },
]
const divisionOf = (row: Record<string, unknown>) =>
  row.division_id == null ? null : String(row.division_id)

describe("filterByText", () => {
  it("matches any field, ignoring case", () => {
    expect(filterByText(rows, "BET", (row) => [row.name])).toEqual([rows[1]])
    expect(filterByText(rows, "  ", (row) => [row.name])).toEqual(rows)
  })
})

describe("filterByDivision", () => {
  it("keeps one division or the unassigned rows", () => {
    expect(filterByDivision(rows, "10", divisionOf)).toHaveLength(2)
    expect(filterByDivision(rows, UNASSIGNED, divisionOf)).toEqual([rows[1]])
    expect(filterByDivision(rows, "", divisionOf)).toEqual(rows)
  })
})

describe("optionValues", () => {
  it("returns sorted distinct values without blanks", () => {
    expect(optionValues(rows, (row) => String(row.status))).toEqual(["active", "forming"])
    expect(optionValues([{ s: "" }], (row) => String(row.s))).toEqual([])
  })
})
