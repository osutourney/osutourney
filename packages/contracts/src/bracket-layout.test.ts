import { describe, expect, it } from "vitest"
import { layoutBracketTree } from "./bracket-layout.js"

describe("layoutBracketTree", () => {
  it("centers a parent between its two feeders", () => {
    const layout = layoutBracketTree([
      { id: "a", index: 0, next_node_id: "c" },
      { id: "b", index: 1, next_node_id: "c" },
      { id: "c", index: 2 },
    ])

    expect(layout.rounds).toHaveLength(2)
    expect(layout.rounds[0]?.nodes.map((n) => n.id)).toEqual(["a", "b"])
    expect(layout.rounds[1]?.nodes.map((n) => n.id)).toEqual(["c"])

    const round0 = layout.rounds[0]?.nodes ?? []
    const round1 = layout.rounds[1]?.nodes ?? []
    const a = round0.find((n) => n.id === "a")
    const b = round0.find((n) => n.id === "b")
    const c = round1.find((n) => n.id === "c")
    expect(a && b && c).toBeTruthy()
    if (!a || !b || !c) return
    expect(c.slot).toBe((a.slot + b.slot) / 2)
    expect(layout.edges).toEqual([
      { from: "a", to: "c" },
      { from: "b", to: "c" },
    ])
  })

  it("ignores loser_next when placing columns (winner path only)", () => {
    const layout = layoutBracketTree([
      { id: "u1", index: 0, next_node_id: "uf", loser_next_node_id: "l1" },
      { id: "u2", index: 1, next_node_id: "uf", loser_next_node_id: "l1" },
      { id: "uf", index: 2 },
    ])
    expect(layout.rounds).toHaveLength(2)
    expect(layout.rounds[0]?.nodes).toHaveLength(2)
    expect(layout.rounds[1]?.nodes.map((n) => n.id)).toEqual(["uf"])
  })

  it("uses the shared roundLabel as the column title", () => {
    const layout = layoutBracketTree([
      { id: "a", index: 0, next_node_id: "c", roundLabel: "Round of 32" },
      { id: "b", index: 1, next_node_id: "c", roundLabel: "Round of 32" },
      { id: "c", index: 2, roundLabel: "Round of 16" },
    ])
    expect(layout.rounds[0]?.label).toBe("Round of 32")
    expect(layout.rounds[1]?.label).toBe("Round of 16")
  })

  it("keeps an 8-team tree aligned through semis and final", () => {
    const nodes = [
      { id: "q1", index: 0, next_node_id: "s1" },
      { id: "q2", index: 1, next_node_id: "s1" },
      { id: "q3", index: 2, next_node_id: "s2" },
      { id: "q4", index: 3, next_node_id: "s2" },
      { id: "s1", index: 4, next_node_id: "f" },
      { id: "s2", index: 5, next_node_id: "f" },
      { id: "f", index: 6 },
    ]
    const layout = layoutBracketTree(nodes)
    expect(layout.rounds).toHaveLength(3)

    const byId = new Map(
      layout.rounds.flatMap((round) => round.nodes.map((node) => [node.id, node] as const)),
    )
    const q1 = byId.get("q1")
    const q2 = byId.get("q2")
    const q3 = byId.get("q3")
    const q4 = byId.get("q4")
    const s1 = byId.get("s1")
    const s2 = byId.get("s2")
    const f = byId.get("f")
    expect(q1 && q2 && q3 && q4 && s1 && s2 && f).toBeTruthy()
    if (!q1 || !q2 || !q3 || !q4 || !s1 || !s2 || !f) return
    expect(s1.slot).toBe((q1.slot + q2.slot) / 2)
    expect(s2.slot).toBe((q3.slot + q4.slot) / 2)
    expect(f.slot).toBe((s1.slot + s2.slot) / 2)
  })

  it("aligns losers fed by Ro32 under column 0 when the full tree is provided", () => {
    const all = [
      { id: "u0", index: 0, next_node_id: "u1", loser_next_node_id: "l0", roundLabel: "Round of 32" },
      { id: "u1", index: 1, loser_next_node_id: "l1", roundLabel: "Round of 16" },
      { id: "l0", index: 2, next_node_id: "l1", roundLabel: "Losers 1" },
      { id: "l1", index: 3, roundLabel: "Losers 2" },
    ]
    const lower = layoutBracketTree(
      all.filter((n) => n.id.startsWith("l")),
      all,
    )
    expect(lower.columnOffset).toBe(0)
    expect(lower.rounds[0]?.nodes.map((n) => n.id)).toEqual(["l0"])
    expect(lower.rounds[1]?.nodes.map((n) => n.id)).toEqual(["l1"])
  })
})
