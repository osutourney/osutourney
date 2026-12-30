import { describe, expect, it } from "vitest"
import { beatmapDetails } from "./rounds-panel-model"
import { readBeatmap } from "./scores-grid-model"

const legacy = {
  id: "0c6e21bd-c66a-41c1-a3e7-cad2ed922fc5",
  beatmap_id: "5492179",
  osu_beatmap_id: "5492179",
  osu_beatmapset_id: "2494196",
  title: "Killing me",
}

describe("sheets saved before numeric ids", () => {
  it("knows a map by the id its votes use, not by the osu! number", () => {
    expect(readBeatmap(legacy)).toMatchObject({ id: legacy.id, osuId: "5492179", setId: "2494196", title: "Killing me" })
  })

  it("keeps beatmap_id when it names the map of another row", () => {
    expect(readBeatmap({ id: 9, beatmap_id: 41, osu_beatmap_id: "5492179" }).id).toBe("41")
  })

  it("reads the details kept in one list for all rounds", () => {
    const workspace = { settings: { beatmapDetails: { [legacy.id]: { title: "Killing me", coverUrl: "cover.jpg" } } } }
    expect(beatmapDetails(workspace, "1", legacy.id)).toMatchObject({ title: "Killing me", cover: "cover.jpg" })
  })
})
