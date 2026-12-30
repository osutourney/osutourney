import { describe, expect, it } from "vitest"
import {
  addMatchTab,
  bindMpChannel,
  pickThemedEdition,
  removeMatchTab,
  tabMatchIndex,
  type OpenMatchTab,
} from "./match-tabs"

const tab = (id: string): OpenMatchTab => ({
  lobby: { id, name: `Lobby ${id}` } as OpenMatchTab["lobby"],
  edition: { id: "1" } as OpenMatchTab["edition"],
  ircChannel: null,
})

describe("match tabs", () => {
  it("adds a tab once", () => {
    const tabs = addMatchTab([], tab("1"))
    expect(addMatchTab(tabs, tab("1"))).toBe(tabs)
    expect(addMatchTab(tabs, tab("2"))).toHaveLength(2)
  })

  it("removes a tab by lobby id", () => {
    expect(removeMatchTab([tab("1"), tab("2")], "1").map((item) => item.lobby.id)).toEqual(["2"])
  })

  it("binds the room only to its own match", () => {
    const [first, second] = bindMpChannel([tab("1"), tab("2")], "2", "99")
    expect(first?.ircChannel).toBeNull()
    expect(second?.ircChannel).toBe("#mp_99")
    expect(second?.lobby.externalId).toBe("99")
  })

  it("prefers the loaded edition only when it is the same one", () => {
    const card = { id: "1" } as OpenMatchTab["edition"]
    const same = { id: 1 } as unknown as OpenMatchTab["edition"]
    const other = { id: "2" } as OpenMatchTab["edition"]
    expect(pickThemedEdition(same, card)).toBe(same)
    expect(pickThemedEdition(other, card)).toBe(card)
    expect(pickThemedEdition(undefined, card)).toBe(card)
  })

  it("reads the match index in either spelling", () => {
    expect(tabMatchIndex({ match_index: 3 })).toBe(3)
    expect(tabMatchIndex({ matchIndex: "4" })).toBe(4)
    expect(tabMatchIndex({ match_index: " " })).toBeNull()
    expect(tabMatchIndex(null)).toBeNull()
  })
})
