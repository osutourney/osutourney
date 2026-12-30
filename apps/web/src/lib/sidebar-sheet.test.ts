import * as bbx from "@bbxlang/html"
import { describe, expect, it } from "vitest"
import { readSidebarMenu } from "./sidebar-sheet"

const read = (source: string) => readSidebarMenu(bbx.renderView(source, {}, { keep: ["menu", "menu-item"] }))

describe("readSidebarMenu", () => {
  it("turns menus into sections and keeps loose links in their place", () => {
    expect(read('[menu-item href=/a]Uno[/menu-item][menu label=Gente][menu-item href=/b color=#f00]Dos[/menu-item][/menu]')).toMatchObject([
      { label: null, links: [{ href: "/a", label: "Uno" }] },
      { label: "Gente", links: [{ href: "/b", label: "Dos", color: "#f00" }] },
    ])
  })

  it("drops links that do not lead to a page and empty sections", () => {
    expect(read("[menu label=X][menu-item href=javascript:alert(1)]No[/menu-item][/menu]")).toEqual([])
  })
})
