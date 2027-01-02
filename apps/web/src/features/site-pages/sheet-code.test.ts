import { lint } from "@bbxlang/html/editor"
import { describe, expect, it } from "vitest"
import { applyEdits, byteToIndex, changedRange, indentChange, indexAt, newlineChange } from "./sheet-code"

const apply = (source: string, change: { from: number; to: number; text: string }) =>
  source.slice(0, change.from) + change.text + source.slice(change.to)

describe("sheet code", () => {
  it("reads byte offsets as text indexes", () => {
    expect(byteToIndex("é😀 x", 7)).toBe(4)
    expect(byteToIndex("abc", 99)).toBe(3)
  })

  it("applies the quick fix of a diagnostic after non ASCII text", () => {
    const source = "é😀 [img]https://osu.ppy.sh/a.png[/img]"
    const fix = lint(source).find((item) => item.fix)!.fix!
    expect(applyEdits(source, fix.edits)).toBe('é😀 [img alt=""]https://osu.ppy.sh/a.png[/img]')
  })

  it("finds the smallest change", () => {
    const change = changedRange("one two three", "one 2 three")
    expect(change).toEqual({ from: 4, to: 7, text: "2" })
    expect(apply("aaa", changedRange("aaa", "aaaa"))).toBe("aaaa")
  })

  it("finds the index of a line and column", () => {
    expect(indexAt("ab\ncd\ne", 2, 2)).toBe(4)
    expect(indexAt("ab\ncd", 1, 99)).toBe(2)
  })

  it("indents at the caret and over the selected lines", () => {
    expect(apply("ab", indentChange("ab", 1, 1, false)!)).toBe("a  b")
    expect(apply("a\nb\nc", indentChange("a\nb\nc", 0, 4, false)!)).toBe("  a\n  b\nc")
    expect(apply("  a\n  b", indentChange("  a\n  b", 0, 7, true)!)).toBe("a\nb")
    expect(indentChange("a", 0, 0, true)).toBeNull()
  })

  it("keeps the indentation on a new line", () => {
    expect(apply("  ab", newlineChange("  ab", 4, 4))).toBe("  ab\n  ")
  })
})
