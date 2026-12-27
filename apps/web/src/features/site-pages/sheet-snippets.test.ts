import { lint } from "@bbxlang/html/editor"
import { describe, expect, it } from "vitest"
import { insertSnippet, SHEET_SNIPPETS, type SheetSnippet } from "./sheet-snippets"

const all = SHEET_SNIPPETS.flatMap((group) => group.items)
const byKey = (key: string) => all.find((item) => item.key === key) as SheetSnippet
const apply = (code: string, start: number, end: number, key: string) => {
  const { text, selectStart, selectEnd } = insertSnippet(code, start, end, byKey(key), "Text")
  const next = code.slice(0, start) + text + code.slice(end)
  return { next, selected: next.slice(selectStart, selectEnd) }
}

describe("insertSnippet", () => {
  it("writes valid bbxlang without components of the site", () => {
    for (const snippet of all) {
      const code = insertSnippet("", 0, 0, snippet, "Text").text.replace("https://[/", "https://osu.ppy.sh/a.png[/")
      expect(lint(code).filter((item) => item.severity === "error"), snippet.key).toEqual([])
    }
  })

  it("puts the selection inside the tag", () => {
    expect(apply("hello world", 6, 11, "bold")).toEqual({ next: "hello [b]world[/b]", selected: "world" })
  })

  it("selects the example when nothing was selected", () => {
    expect(apply("", 0, 0, "alert")).toEqual({ next: "[alert type=info]Text[/alert]", selected: "Text" })
    expect(apply("", 0, 0, "list")).toEqual({ next: "[list]\n[*] Text\n[/list]", selected: "Text" })
  })

  it("gives blocks lines of their own", () => {
    expect(apply("ab", 1, 1, "heading").next).toBe("a\n[h2]Text[/h2]\nb")
    expect(apply("a\nb", 2, 2, "heading").next).toBe("a\n[h2]Text[/h2]\nb")
  })

  it("makes an item of each selected line", () => {
    expect(apply("a\nb", 0, 3, "list").next).toBe("[list]\n[*] a\n[*] b\n[/list]")
  })

  it("never drops the selection", () => {
    expect(apply("a", 0, 1, "divider").next).toBe("a\n[divider]")
  })
})
