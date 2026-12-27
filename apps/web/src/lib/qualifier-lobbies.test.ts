import { describe, expect, it } from "vitest"
import { openQualifierLobbies } from "./qualifier-lobbies"

describe("openQualifierLobbies", () => {
  it("keeps the lobbies of qualifier rounds that did not start", () => {
    const rounds = [
      { id: 1, name: "Qualifiers", settings: { code: "qualifiers" } },
      { id: 2, name: "Quarterfinals", settings: { code: "qf" } },
    ]
    const lobbies = [
      { id: 10, round_id: 1, status: "scheduled", settings: {} },
      { id: 11, round_id: 1, status: "closed", settings: {} },
      { id: 12, round_id: 2, status: "scheduled", settings: {} },
      { id: 13, round_id: 1, status: "scheduled", settings: { bracket_node_id: 5 } },
    ]
    expect(openQualifierLobbies(lobbies, rounds).map((lobby) => lobby.id)).toEqual([10])
  })
})
