import { describe, expect, it } from "vitest"
import type { RemoteMatch, RemotePlayer, RemoteTeam } from "../../lib/remote-api"
import {
  groupMatchesByDate,
  humanizeOption,
  idOf,
  rostersByTeam,
  scoreOf,
  sideMark,
  UNSCHEDULED,
} from "./edition-match-helpers"

const match = (row: Record<string, unknown>) => row as unknown as RemoteMatch

describe("edition match helpers", () => {
  it("reads the first filled key", () => {
    expect(idOf({ a: " ", b: 2 }, "a", "b")).toBe("2")
    expect(idOf({}, "a")).toBeNull()
  })

  it("prints a score only when both sides have one", () => {
    expect(scoreOf(match({ result: { home_score: 2, awayScore: 0 } }))).toBe("2 – 0")
    expect(scoreOf(match({ result: { home_score: 2 } }))).toBe("—")
  })

  it("humanizes status values", () => {
    expect(humanizeOption("in_progress")).toBe("In Progress")
  })

  it("orders rosters and fills a side from its lead player", () => {
    const players = [
      { id: 1, team_id: 5, rank: 1, isReserve: true },
      { id: 2, team_id: 5, rank: 900 },
      { id: 3, teamId: 5, rank: 100, osuId: 77, countryCode: "MX" },
    ] as unknown as RemotePlayer[]
    const rosters = rostersByTeam(players)
    expect(rosters.get("5")?.map((p) => p.id)).toEqual([3, 2, 1])

    const teams = new Map([["5", { id: 5, name: "Alpha" } as unknown as RemoteTeam]])
    expect(sideMark("5", teams, rosters)).toEqual({
      name: "Alpha",
      logo: "https://a.ppy.sh/77",
      country: "MX",
      muted: false,
    })
    expect(sideMark(null, teams, rosters).name).toBe("TBD")
    expect(sideMark("9", teams, rosters)).toMatchObject({ name: "9", muted: true })
  })

  it("groups by day with unscheduled matches last", () => {
    const groups = groupMatchesByDate([
      match({ id: 1 }),
      match({ id: 2, scheduledAt: "2026-02-02T10:00:00Z" }),
      match({ id: 3, scheduled_at: "2026-02-01T10:00:00Z" }),
    ])
    expect(groups.map((g) => g.key)).toEqual(["2026-02-01", "2026-02-02", UNSCHEDULED])
  })
})
