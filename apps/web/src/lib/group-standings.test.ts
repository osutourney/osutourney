import { describe, expect, it } from "vitest"
import { computeGroupStandings } from "./group-standings"

describe("computeGroupStandings", () => {
  it("returns no groups without matches", () => {
    expect(computeGroupStandings([])).toEqual([])
  })

  it("splits teams into groups by who plays whom and ranks by points", () => {
    const groups = computeGroupStandings([
      { home_team_id: 1, away_team_id: 2, winner_team_id: 2, status: "finished" },
      { home_team_id: 1, away_team_id: 3, winner_team_id: 3, status: "finished" },
      { home_team_id: 2, away_team_id: 3, winner_team_id: 2, status: "finished" },
      { home_team_id: 10, away_team_id: 11, winner_team_id: 10, status: "finished" },
    ])
    expect(groups.map((group) => group.name)).toEqual(["A", "B"])
    expect(groups[0]?.rows.map((row) => [row.teamId, row.points, row.rank])).toEqual([
      ["2", 6, 1],
      ["3", 3, 2],
      ["1", 0, 3],
    ])
    expect(groups[1]?.rows[0]).toMatchObject({ teamId: "10", wins: 1, played: 1 })
  })

  it("links teams of pending matches without counting them", () => {
    const [group] = computeGroupStandings([{ home_team_id: 5, away_team_id: 6, status: "scheduled" }])
    expect(group?.rows.map((row) => row.played)).toEqual([0, 0])
  })

  it("ignores matches missing a team", () => {
    expect(computeGroupStandings([{ home_team_id: 1, away_team_id: null }])).toEqual([])
  })
})
