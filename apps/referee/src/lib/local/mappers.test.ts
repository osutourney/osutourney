import { describe, expect, it } from "vitest"
import { toRemoteMappool } from "./mappers"

describe("toRemoteMappool", () => {
  it("lists the maps in slot order, tiebreaker last", () => {
    const beatmaps = ["TB", "FM1", "DT1", "NM2", "HR1", "HD1", "NM1"].map((slot) => ({ id: slot, slot }))
    const pool = toRemoteMappool({ id: "p", name: "Pool", beatmaps })
    expect(pool.beatmaps?.map((map) => map.slot)).toEqual(["NM1", "NM2", "HD1", "HR1", "DT1", "FM1", "TB"])
  })
})
