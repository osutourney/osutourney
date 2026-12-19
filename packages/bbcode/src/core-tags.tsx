import { createElement as h, type CSSProperties, type ReactNode } from "react"
import { createRegistry, defineTag } from "./registry.js"
import { sanitizeColor, sanitizeSize, sanitizeUrl } from "./sanitize.js"
import type { TagDefinition } from "./types.js"

const simple = (name: string, element: string): TagDefinition =>
  defineTag({ name, render: ({ key, children }) => h(element, { key, className: `bbcode-${name}` }, children) })

const styled = (
  name: string,
  element: string,
  style: (arg: string | undefined) => CSSProperties | null,
  arg: (a: string | undefined) => string | undefined = (a) => a,
): TagDefinition =>
  defineTag({
    name,
    render: ({ key, node, children }) => {
      const s = style(arg(node.arg))
      return h(element, { key, className: `bbcode-${name}`, style: s ?? undefined }, children)
    },
  })

const heading = (name: string, level: number): TagDefinition =>
  defineTag({ name, render: ({ key, children }) => h(`h${level}`, { key, className: "bbcode-heading" }, children) })

const cell = (name: "td" | "th"): TagDefinition =>
  defineTag({
    name,
    render: ({ key, node, children }) => {
      const span = (v: string | undefined): number | undefined => {
        const n = Number(v)
        return Number.isInteger(n) && n > 1 && n <= 50 ? n : undefined
      }
      return h(name, { key, colSpan: span(node.attrs.colspan), rowSpan: span(node.attrs.rowspan) }, children)
    },
  })

const EXTERNAL_REL = "noopener noreferrer nofollow"

export const coreTags: TagDefinition[] = [
  simple("b", "strong"),
  simple("i", "em"),
  simple("u", "u"),
  simple("s", "s"),
  styled("color", "span", (c) => (c ? { color: c } : null), (a) => sanitizeColor(a) ?? undefined),
  styled("size", "span", (s) => (s ? { fontSize: s } : null), (a) => sanitizeSize(a) ?? undefined),
  styled("center", "div", () => ({ textAlign: "center" })),
  defineTag({
    name: "quote",
    render: ({ key, node, children }) =>
      h(
        "blockquote",
        { key, className: "bbcode-quote" },
        node.arg ? h("cite", { className: "bbcode-quote__author" }, node.arg) : null,
        children,
      ),
  }),
  defineTag({
    name: "code",
    raw: true,
    render: ({ key, text }) => h("pre", { key, className: "bbcode-code" }, h("code", null, text)),
  }),
  defineTag({
    name: "spoiler",
    render: ({ key, node, children }) =>
      h(
        "details",
        { key, className: "bbcode-spoiler" },
        h("summary", null, node.arg || "Spoiler"),
        children,
      ),
  }),
  defineTag({
    name: "list",
    render: ({ key, node, children }) =>
      h(node.arg === "1" ? "ol" : "ul", { key, className: "bbcode-list" }, children),
  }),
  defineTag({
    name: "*",
    autoCloseSibling: true,
    render: ({ key, children }) => h("li", { key }, children),
  }),
  defineTag({
    name: "url",
    render: ({ key, node, children, text }) => {
      const href = sanitizeUrl(node.arg ?? text)
      if (!href) return h("span", { key }, children)
      return h(
        "a",
        { key, href, rel: EXTERNAL_REL, target: "_blank", className: "bbcode-link" },
        children,
      )
    },
  }),
  defineTag({
    name: "img",
    render: ({ key, text }) => {
      const src = sanitizeUrl(text)
      if (!src) return h("span", { key }, text)
      return h("img", {
        key,
        src,
        alt: "",
        loading: "lazy",
        referrerPolicy: "no-referrer",
        className: "bbcode-img",
      })
    },
  }),
  defineTag({
    name: "table",
    render: ({ key, children }) => h("table", { key, className: "bbcode-table" }, h("tbody", null, children as ReactNode)),
  }),
  defineTag({ name: "tr", render: ({ key, children }) => h("tr", { key }, children) }),
  cell("td"),
  cell("th"),
  ...[1, 2, 3, 4, 5, 6].map((n) => heading(`h${n}`, n)),
  heading("heading", 2),
  defineTag({ name: "hr", void: true, render: ({ key }) => h("hr", { key, className: "bbcode-hr" }) }),
]

export const coreRegistry = createRegistry(coreTags)
