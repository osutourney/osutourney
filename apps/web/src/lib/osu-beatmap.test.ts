import { describe, expect, it } from "vitest"
import { coverUrlValue, nextSlot, parseOsuBeatmapId } from "./osu-beatmap"

describe("parseOsuBeatmapId", () => {
  it("reads ids and links to one difficulty", () => {
    for (const text of [
      " 456 ",
      "https://osu.ppy.sh/beatmapsets/123#osu/456",
      "https://osu.ppy.sh/beatmaps/456",
      "osu.ppy.sh/b/456?m=0",
    ]) expect(parseOsuBeatmapId(text)).toBe("456")
  })

  it("rejects set links and anything else", () => {
    for (const text of ["", "0", "abc", "https://osu.ppy.sh/beatmapsets/123"]) {
      expect(parseOsuBeatmapId(text)).toBeNull()
    }
  })
})

describe("coverUrlValue", () => {
  it("keeps the address inside the quotes", () => {
    expect(coverUrlValue("https://x/a(1).jpg")).toBe('url("https://x/a(1).jpg")')
    expect(coverUrlValue('a"b')).toBe('url("a%22b")')
  })
})

describe("nextSlot", () => {
  it("counts up numbered slots only", () => {
    expect(["NM1", "HD9", "TB"].map(nextSlot)).toEqual(["NM2", "HD10", "TB"])
  })
})
