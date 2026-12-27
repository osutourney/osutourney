import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { render as renderHtml } from "@bbxlang/html"
import { BbxView } from "@bbxlang/react"
import { isValidElement, type ReactElement, type ReactNode } from "react"
import { describe, expect, it } from "vitest"
import { sheetComponents } from "./bbx-components"
import { fieldsOf, filterQuery, SheetFilterBar } from "./bbx-filter-bar"
import { renderSheet } from "./bbx-render"
import { bbxMessages, SITE_DRAWS } from "./bbx-sheet"

const render = (source: string, data: Record<string, unknown> = {}) => renderSheet(source, data, bbxMessages("es"))

describe("renderSheet", () => {
  it("writes the links to the site as paths, and leaves the others", () => {
    const view = JSON.stringify(render("[url={{edition.href}}]a[/url][url=https://osu.ppy.sh/u/2]b[/url]", {
      edition: { href: "https://site.test/es/tournaments/1/editions/2" },
    }))
    expect(view).toContain('href=\\"/es/tournaments/1/editions/2\\"')
    expect(view).toContain("https://osu.ppy.sh/u/2")
  })

  it("leaves to the site what it draws", () => {
    expect([...SITE_DRAWS].sort()).toEqual(Object.keys(sheetComponents).sort())
    expect(render('[audio src="https://b.ppy.sh/preview/1.mp3"]')).toMatchObject({
      children: [{ use: "audio", props: { src: "https://b.ppy.sh/preview/1.mp3" } }],
    })
  })

  it("gives the look of the kit to the tags it does not draw", () => {
    expect(JSON.stringify(render("[button href=https://osu.ppy.sh]a[/button]"))).toMatch(/\bbtn\b.*\bbtn--default\b/)
    expect(JSON.stringify(render("[badge type=error]a[/badge]"))).toContain("status-chip__danger")
  })

  it("draws the icons of the components of the site, also inside others", () => {
    const view = JSON.stringify(render("[card title=a icon=user][stats][stat label=b value=1 icon=star][/stats][/card]"))
    expect(view.match(/"icon":"<svg/g)).toHaveLength(2)
  })
})

describe("factory sheets", () => {
  it("use icons that exist", () => {
    const folder = fileURLToPath(new URL("../../../../../packages/site-templates/src/", import.meta.url))
    const sheets = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".bbx"))
    const names = new Set(sheets.flatMap((file) =>
      [...readFileSync(folder + file, "utf8").matchAll(/\bicon=([a-z0-9-]+)/g)].map((match) => match[1])))
    expect(names.size).toBeGreaterThan(0)
    expect([...names].filter((name) => !renderHtml(`[icon=${name}]`).includes("<svg"))).toEqual([])
  })
})

describe("filter bar", () => {
  const find = (node: ReactNode): ReactElement<{ children?: ReactNode }> | undefined => {
    if (Array.isArray(node)) return node.map(find).find(Boolean)
    if (!isValidElement<{ children?: ReactNode }>(node)) return undefined
    return node.type === SheetFilterBar ? node : find(node.props.children)
  }

  it("finds the fields of the sheet, also inside boxes", () => {
    const view = render(
      "[filters][box][field name=q type=search value=ab][/box][field name=round type=select placeholder=All options={{options}}][field name=limit type=select options={{options}}][/filters]",
      { options: [{ value: "1", label: "One" }] },
    )
    const bar = find(BbxView({ view, components: sheetComponents }))
    expect(fieldsOf(bar?.props.children).map(({ name, type }) => [name, type])).toEqual([
      ["q", "search"],
      ["round", "select"],
      ["limit", "select"],
    ])
  })

  it("leaves empty filters out of the address", () => {
    expect(filterQuery({ q: " peppy ", round: "", limit: "20" })).toBe("?q=peppy&limit=20")
    expect(filterQuery({ q: " " })).toBe("")
  })
})
