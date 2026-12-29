import { describe, expect, it } from "vitest"
import type { MyTeamCard } from "@/features/dashboard/api"
import { filterIndependentWorkspaces, filterMyTeams, myTeamFilterOptions } from "./my-teams-filters"

function team(overrides: Partial<MyTeamCard>): MyTeamCard {
  return {
    id: 1,
    name: "Alpha",
    logo_url: null,
    tournament_id: 10,
    tournament_name: "Cup",
    edition_id: 100,
    edition_name: "Edition 2026",
    status: "ongoing",
    gamemode: "osu",
    team_size: 2,
    min_rank: null,
    max_rank: null,
    is_captain: false,
    ...overrides,
  }
}

const rows = [
  team({ id: 1 }),
  team({ id: 2, name: "Beta", tournament_id: 11, tournament_name: "League", edition_id: 110, gamemode: "taiko" }),
]
const none = { q: "", tournament: "", edition: "", gamemode: "" }

describe("filterMyTeams", () => {
  it("returns everything without filters", () => {
    expect(filterMyTeams(rows, none)).toHaveLength(2)
  })

  it("filters by tournament, game mode and search text", () => {
    expect(filterMyTeams(rows, { ...none, tournament: "11" }).map((r) => r.id)).toEqual([2])
    expect(filterMyTeams(rows, { ...none, gamemode: "osu" }).map((r) => r.id)).toEqual([1])
    expect(filterMyTeams(rows, { ...none, q: "league" }).map((r) => r.id)).toEqual([2])
  })
})

describe("independent workspaces", () => {
  const workspaces = [
    { id: 1, name: "Practice room", standalone: true },
    { id: 2, name: "Linked", edition_id: 100 },
    { id: 3, name: "Scrim prep" },
  ]

  it("keeps only standalone workspaces and matches by name", () => {
    expect(filterIndependentWorkspaces(workspaces, none).map((w) => w.id)).toEqual([1, 3])
    expect(filterIndependentWorkspaces(workspaces, { ...none, q: "scrim" }).map((w) => w.id)).toEqual([3])
  })

  it("hides them when a tournament-only filter or the teams kind is active", () => {
    expect(filterIndependentWorkspaces(workspaces, { ...none, tournament: "10" })).toEqual([])
    expect(filterIndependentWorkspaces(workspaces, { ...none, kind: "team" })).toEqual([])
    expect(filterMyTeams(rows, { ...none, kind: "independent" })).toEqual([])
  })
})

describe("myTeamFilterOptions", () => {
  it("narrows editions to the selected tournament", () => {
    expect(myTeamFilterOptions(rows, "11").editions).toEqual([
      { value: "110", label: "Edition 2026" },
    ])
    expect(myTeamFilterOptions(rows, "").gamemodes).toEqual(["osu", "taiko"])
  })
})
