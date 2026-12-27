import { describe, expect, it } from "vitest"
import { asPagedList, joinPagedLists, type PagedList } from "./paged-list"

function apiPage(items: string[], page: number, total: number): PagedList<string> {
  return { items, meta: { page, limit: 2, total, pages: Math.ceil(total / 2) } }
}

describe("joinPagedLists", () => {
  const rest = ["x", "y", "z"]

  it("fills the page where the first list ends with the second one", () => {
    expect(joinPagedLists(apiPage(["a", "b"], 1, 3), rest, 1, 2)).toMatchObject({ first: ["a", "b"], rest: [] })
    expect(joinPagedLists(apiPage(["c"], 2, 3), rest, 2, 2)).toMatchObject({ first: ["c"], rest: ["x"] })
  })

  it("drops the last page the API repeats once the first list is over", () => {
    expect(joinPagedLists(apiPage(["c"], 2, 3), rest, 3, 2)).toEqual({
      first: [],
      rest: ["y", "z"],
      meta: { page: 3, limit: 2, total: 6, pages: 3 },
    })
  })

  it("pages the second list alone", () => {
    expect(joinPagedLists(asPagedList<string>([]), rest, 2, 2)).toMatchObject({ first: [], rest: ["z"] })
  })
})
