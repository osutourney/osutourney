import { describe, expect, it } from "vitest"
import type { RemotePlayer, RemoteTeam } from "../../lib/remote-api"
import {
  banchoLobbyNameFor,
  isLobbyFinished,
  qualifierColumns,
  qualifierTeamIdsOf,
  resolveMpId,
  teamRoster,
  teamSeed,
} from "./match-view"

const team = { id: 1, name: "Alpha", seed: 2.7 } as unknown as RemoteTeam
const players = [{ id: 10, team_id: 1 }, { id: 11, team_id: 2 }] as unknown as RemotePlayer[]

describe("match view", () => {
  it("knows the finished lobby statuses", () => {
    expect(["finished", "completed", "closed", "forfeit"].every(isLobbyFinished)).toBe(true)
    expect(isLobbyFinished("open")).toBe(false)
    expect(isLobbyFinished(undefined)).toBe(false)
  })

  it("floors positive seeds only", () => {
    expect(teamSeed(team)).toBe(2)
    expect(teamSeed({ ...team, seed: 0 } as RemoteTeam)).toBeNull()
    expect(teamSeed(undefined)).toBeNull()
  })

  it("keeps the players of a team", () => {
    expect(teamRoster(players, team).map((p) => p.id)).toEqual([10])
    expect(teamRoster(players, undefined)).toEqual([])
  })

  it("builds qualifier columns, naming unknown teams by id", () => {
    const ids = qualifierTeamIdsOf([1, 2])
    expect(qualifierColumns(ids, [team], players).map((c) => [c.name, c.roster.length])).toEqual([
      ["Alpha", 1],
      ["2", 1],
    ])
    expect(qualifierTeamIdsOf("1")).toEqual([])
  })

  it("prefers the lobby name until both teams are known", () => {
    const base = { abbreviation: "OT", redTeamName: "A", blueTeamName: "B", lobbyName: "Stored" }
    expect(banchoLobbyNameFor({ ...base, hasBothTeams: false })).toBe("Stored")
    expect(banchoLobbyNameFor({ ...base, hasBothTeams: true })).not.toBe("Stored")
  })

  it("takes the room from the channel first", () => {
    expect(resolveMpId("#mp_5", 9)).toBe("5")
    expect(resolveMpId(null, 9)).toBe("9")
    expect(resolveMpId(null, null)).toBeNull()
  })
})
