import { describe, expect, it } from "vitest"
import {
  parsePortalRichText,
  sanitizePortalRichText,
  wrapSelection,
} from "@osutourney/portal"

describe("sanitizePortalRichText", () => {
  it("strips HTML and script while keeping markdown markers", () => {
    expect(sanitizePortalRichText("<b>hi</b> **ok**")).toBe("hi **ok**")
    expect(sanitizePortalRichText("<script>alert(1)</script>safe")).toBe("safe")
    expect(sanitizePortalRichText("javascript:alert(1)")).toBe("alert(1)")
  })
})

describe("parsePortalRichText", () => {
  it("parses bold, italic, strike, code and safe links", () => {
    const nodes = parsePortalRichText("**bold** *it* ~~x~~ `code` [go](https://osu.ppy.sh)")
    expect(nodes).toEqual([
      { type: "bold", children: [{ type: "text", value: "bold" }] },
      { type: "text", value: " " },
      { type: "italic", children: [{ type: "text", value: "it" }] },
      { type: "text", value: " " },
      { type: "strike", children: [{ type: "text", value: "x" }] },
      { type: "text", value: " " },
      { type: "code", children: [{ type: "text", value: "code" }] },
      { type: "text", value: " " },
      {
        type: "link",
        href: "https://osu.ppy.sh",
        children: [{ type: "text", value: "go" }],
      },
    ])
  })

  it("rejects unsafe link schemes as plain text", () => {
    const nodes = parsePortalRichText("[x](javascript:alert(1))")
    expect(nodes.some((node) => node.type === "link")).toBe(false)
    expect(nodes.some((node) => node.type === "text" && node.value.includes("[x]"))).toBe(true)
  })
})

describe("wrapSelection", () => {
  it("wraps the selected range and returns the new caret", () => {
    expect(wrapSelection("hello world", 6, 11, "**")).toEqual({
      value: "hello **world**",
      selectionStart: 8,
      selectionEnd: 13,
    })
    expect(wrapSelection("abc", 0, 3, "[", "](https://example.com)")).toEqual({
      value: "[abc](https://example.com)",
      selectionStart: 1,
      selectionEnd: 4,
    })
  })
})
