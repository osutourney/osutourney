import { describe, expect, it } from "vitest"
import { cardStaff, editionDatesLabel, editionFactChips, rankRangeLabel } from "./edition-card"

describe("rankRangeLabel", () => {
  it("formats closed and open ranges", () => {
    expect(rankRangeLabel({ minRank: 100000, maxRank: 999000 })).toBe("#100K - #999K")
    expect(rankRangeLabel({ minRank: 5000 })).toBe("#5K+")
    expect(rankRangeLabel({ maxRank: 800 })).toBe("≤ #800")
    expect(rankRangeLabel({})).toBeNull()
  })
})

describe("editionFactChips", () => {
  it("lists mode, team format and rank, skipping what is unknown", () => {
    expect(editionFactChips({ gamemode: "osu", teamSize: 2, minRank: 1000, maxRank: 5000 })).toEqual([
      "osu!",
      "2v2",
      "#1K - #5K",
    ])
    expect(editionFactChips({})).toEqual([])
  })
})

describe("editionDatesLabel", () => {
  it("joins both ends and tolerates one missing", () => {
    const both = editionDatesLabel({ startsAt: "2027-02-02T12:00:00Z", endsAt: "2027-02-27T12:00:00Z" }, "en")
    expect(both).toBe("Feb 2, 2027 - Feb 27, 2027")
    expect(editionDatesLabel({ startsAt: "2027-02-02T12:00:00Z" }, "en")).toBe("Feb 2, 2027")
    expect(editionDatesLabel({ startsAt: "2027-02-02T12:00:00Z" }, "en-US")).toBe("Feb 2, 2027")
    expect(editionDatesLabel({}, "en")).toBeNull()
  })
})

describe("cardStaff", () => {
  it("keeps named staff in API order and drops malformed entries", () => {
    expect(
      cardStaff({
        staff: [
          { name: "owner", avatar: "https://cdn/a.png", role: "host" },
          { name: "coach", avatar: null, role: "co_host" },
          { avatar: "x" },
          "nope",
        ],
        staff_count: 9,
      }),
    ).toEqual({
      people: [
        { name: "owner", avatar: "https://cdn/a.png", role: "host" },
        { name: "coach", avatar: undefined, role: "co_host" },
      ],
      total: 9,
    })
    expect(cardStaff({})).toEqual({ people: [], total: 0 })
  })
})
