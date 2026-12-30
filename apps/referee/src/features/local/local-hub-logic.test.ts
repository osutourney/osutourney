import { describe, expect, it } from "vitest"
import type { LocalBeatmap, LocalEditionBundle } from "../../lib/local/schema"
import {
  beatmapInput,
  formatMessageKey,
  lookupFromBeatmap,
  matchPayload,
  pendingRemoveMessageKey,
} from "./local-hub-logic"

const stored: LocalBeatmap = { id: "b1", slot: "NM1", osuBeatmapId: "42", title: "Old", sr: 5 }
const teams = [{ id: "a" }, { id: "b" }] as LocalEditionBundle["teams"]

describe("local hub logic", () => {
  it("labels formats and removals", () => {
    expect(formatMessageKey("play_all")).toBe("localFormatPlayAll")
    expect(pendingRemoveMessageKey({ kind: "player", playerId: "p" })).toBe(
      "localRemovePlayerConfirm",
    )
  })

  it("previews a stored beatmap only when it has a numeric id", () => {
    expect(lookupFromBeatmap(stored)).toMatchObject({ id: 42, title: "Old", starRating: 5 })
    expect(lookupFromBeatmap({ ...stored, osuBeatmapId: "" })).toBeNull()
    expect(lookupFromBeatmap({ ...stored, osuBeatmapId: "x" })).toBeNull()
  })

  it("keeps the stored data when nothing new was looked up", () => {
    const form = { editingBeatmapId: "b1", slot: "NM2", osuId: " ", tiebreaker: false, lookup: null }
    expect(beatmapInput(form, stored)).toMatchObject({
      id: "b1",
      slot: "NM2",
      osuBeatmapId: "42",
      title: "Old",
      tiebreaker: undefined,
    })
  })

  it("prefers the lookup and flags a tiebreaker", () => {
    const form = {
      editingBeatmapId: null,
      slot: "TB",
      osuId: "7",
      tiebreaker: true,
      lookup: { id: 7, title: "New" },
    }
    expect(beatmapInput(form, stored)).toMatchObject({
      osuBeatmapId: 7,
      title: "New",
      tiebreaker: true,
      unbannable: true,
      unprotectable: true,
    })
  })

  it("assigns sides to team matches and every team to the other formats", () => {
    const form = { name: " ", redTeamId: "a", blueTeamId: "b", mappoolId: "m" }
    expect(matchPayload({ ...form, format: "team_match" }, teams)).toMatchObject({
      name: "Match",
      homeTeamId: "a",
      awayTeamId: "b",
      teamIds: [],
    })
    expect(matchPayload({ ...form, format: "qualifier" }, teams)).toMatchObject({
      homeTeamId: null,
      awayTeamId: null,
      teamIds: ["a", "b"],
    })
  })
})
