import { describe, expect, it } from "vitest"
import { mergeAppealFiles } from "./appeal-files"

const file = (name: string, size = 1000) => ({ name, size })

describe("mergeAppealFiles", () => {
  it("keeps valid files and reports invalid ones", () => {
    const result = mergeAppealFiles([], [file("proof.png"), file("setup.exe"), file("empty.png", 0)])
    expect(result.files.map((entry) => entry.name)).toEqual(["proof.png"])
    expect(result.issues).toEqual([
      { reason: "unsupported_type", name: "setup.exe" },
      { reason: "empty", name: "empty.png" },
    ])
  })

  it("rejects oversized files", () => {
    const result = mergeAppealFiles([], [file("clip.mp4", 11 * 1024 * 1024)])
    expect(result.files).toEqual([])
    expect(result.issues).toEqual([{ reason: "too_large", name: "clip.mp4" }])
  })

  it("stops at the maximum number of files", () => {
    const current = [file("a.png"), file("b.png")]
    const result = mergeAppealFiles(current, [file("c.png"), file("d.png")])
    expect(result.files.map((entry) => entry.name)).toEqual(["a.png", "b.png", "c.png"])
    expect(result.issues).toEqual([{ reason: "too_many" }])
    expect(current).toHaveLength(2)
  })
})
