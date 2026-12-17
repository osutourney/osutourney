import { describe, expect, it } from "vitest"
import { editionDatesLabel, editionFactChips, editionHosts, rankRangeLabel } from "./edition-card"

describe("rankRangeLabel", () => {
  it("formats closed and open ranges", () => {
    expect(rankRangeLabel({ minRank: 100000, maxRank: 999000 })).toBe("100k-999k")
    expect(rankRangeLabel({ minRank: 5000 })).toBe("5k+")
    expect(rankRangeLabel({ maxRank: 800 })).toBe("≤800")
    expect(rankRangeLabel({})).toBeNull()
  })
})

describe("editionFactChips", () => {
  it("lists mode, team format and rank, skipping what is unknown", () => {
    expect(editionFactChips({ gamemode: "osu", teamSize: 2, minRank: 1000, maxRank: 5000 })).toEqual([
      "osu!",
      "2v2",
      "1k-5k",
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

describe("editionHosts", () => {
  it("keeps named hosts and drops malformed entries", () => {
    expect(
      editionHosts({
        hosts: [
          { name: "owner", avatar: "https://cdn/a.png", role: "host" },
          { name: "coach", avatar: null, role: "co_host" },
          { avatar: "x" },
          "nope",
        ],
      }),
    ).toEqual([
      { name: "owner", avatar: "https://cdn/a.png", role: "host" },
      { name: "coach", avatar: undefined, role: "co_host" },
    ])
    expect(editionHosts({})).toEqual([])
  })
})
