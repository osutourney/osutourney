import { describe, expect, it } from "vitest"
import { splitBracketNodes } from "./bracket-split"

describe("splitBracketNodes", () => {
  it("keeps a single-elimination tree in the upper bracket", () => {
    const nodes = [
      { id: "a", next_node_id: "c" },
      { id: "b", next_node_id: "c" },
      { id: "c" },
    ]
    const { upper, lower } = splitBracketNodes(nodes)
    expect(upper.map((node) => node.id)).toEqual(["a", "b", "c"])
    expect(lower).toEqual([])
  })

  it("moves nodes receiving losers, and what they feed, to the lower bracket", () => {
    const nodes = [
      { id: "u1", next_node_id: "uf", loser_next_node_id: "l1" },
      { id: "u2", next_node_id: "uf", loser_next_node_id: "l1" },
      { id: "uf", next_node_id: "gf" },
      { id: "l1", next_node_id: "lf" },
      { id: "lf", next_node_id: "gf" },
      { id: "gf" },
    ]
    const { upper, lower } = splitBracketNodes(nodes)
    expect(lower.map((node) => node.id)).toEqual(["l1", "lf"])
    expect(upper.map((node) => node.id)).toEqual(["u1", "u2", "uf", "gf"])
  })
})
