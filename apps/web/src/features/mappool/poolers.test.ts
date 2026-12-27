import { describe, expect, it } from "vitest"
import { filterPoolerRows } from "./poolers"

describe("filterPoolerRows", () => {
  it("keeps active staff holding the mappooler role", () => {
    const rows = filterPoolerRows([
      { id: 1, username: "Ana", roles: ["mappooler", "referee"], active: true },
      { id: 2, username: "Bob", roles: ["referee"], active: true },
      { id: 3, username: "Cy", roles: ["mappooler"], active: false },
      { id: 4, username: "Dee", roles: "mappooler" },
    ])
    expect(rows.map((row) => row.username)).toEqual(["Ana", "Dee"])
  })

  it("tolerates unexpected payloads", () => {
    expect(filterPoolerRows(null)).toEqual([])
    expect(filterPoolerRows({ items: [] })).toEqual([])
  })
})
