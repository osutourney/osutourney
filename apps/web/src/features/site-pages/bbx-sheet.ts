import type { View } from "@bbxlang/html"
import { sheetMessages, type SheetMessages } from "@osutourney/i18n"

/* Pure helpers shared by the site and the editor. Rendering lives in `bbx-render.ts`, so the
 * editor (which loads the full bbxlang build) never also loads the render-only module. */

export type BbxMessages = SheetMessages

type Obj = Record<string, unknown>
const isObj = (value: unknown): value is Obj =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value)

/** The `t` block of a sheet; outside renderers get the same one from `GET /bbx/messages`. */
export const bbxMessages = sheetMessages

/** Language a context was written in: the tournament's when it chose one, else the requested one. */
export function contextLanguage(context: Record<string, unknown>, fallback: string): string {
  return typeof context.lng === "string" ? context.lng : fallback
}

/** `edition.staffRoles.host` → its text in `t`, or null. */
export function lookupMessage(t: BbxMessages, key: string): string | null {
  let node: unknown = t
  for (const part of key.split(".")) {
    if (!isObj(node)) return null
    node = node[part]
  }
  return typeof node === "string" ? node : null
}

/** `{teams}` → the value of `teams` in the `labelVars` next to the key. */
function fillVars(text: string, vars: unknown): string {
  if (!isObj(vars)) return text
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => (name in vars ? String(vars[name]) : placeholder))
}

/**
 * Fills every empty `label` / `…Label` next to its `labelKey` / `…LabelKey` (nav items, staff
 * roles, statuses, screening notes) with its text, so templates only read the label. The
 * `{placeholders}` of a text take their values from `labelVars` / `…LabelVars`.
 */
export function resolveLabels<T>(value: T, t: BbxMessages): T {
  if (Array.isArray(value)) return value.map((item) => resolveLabels(item, t)) as T
  if (!isObj(value)) return value
  const out: Obj = {}
  for (const [key, item] of Object.entries(value)) out[key] = resolveLabels(item, t)
  for (const [name, key] of Object.entries(value)) {
    if (typeof key !== "string" || !/^(labelKey|.+LabelKey)$/.test(name)) continue
    const target = name.slice(0, -"Key".length)
    if (out[target] != null && out[target] !== "") continue
    const text = lookupMessage(t, key) ?? (key.split(".").pop() ?? key).replace(/_/g, " ")
    out[target] = fillVars(text, value[`${target}Vars`])
  }
  return out as T
}

/**
 * Official tags the site draws with its own components (`bbx-components.tsx`), as in MDX. Sheets
 * have no tags of ours: written for any other site, they also work here.
 */
export const SITE_DRAWS = [
  "audio", "button", "card", "empty-state", "event", "fact", "facts", "field", "file", "filters", "flag", "hero", "item",
  "items", "matchup", "media-card", "menu", "menu-item", "message", "page-header", "pagination",
  "section-header", "stat", "stats", "timeline", "track",
] as const

/** Classes of the kit for the tags that only need its look: they reach the browser as plain HTML. */
const SITE_CLASSES = {
  button: "btn",
  "button--primary": "btn--default",
  "button--secondary": "btn--outline",
  "button--danger": "btn--destructive",
  "button--ghost": "btn--ghost",
  "button--link": "btn--link",
  "button--sm": "btn--sm",
  "button--lg": "btn--lg",
  copy: "btn btn--ghost btn--sm",
  badge: "badge badge--outline",
  "badge--neutral": "status-chip__neutral",
  "badge--primary": "status-chip__info",
  "badge--info": "status-chip__info",
  "badge--success": "status-chip__success",
  "badge--warning": "status-chip__warning",
  "badge--error": "status-chip__danger",
  "badge--solid": "badge--solid",
  avatar: "avatar",
  "avatar--xs": "avatar--xs",
  "avatar--sm": "avatar--sm",
  "avatar--lg": "avatar--lg",
  "avatar--xl": "avatar--xl",
  "avatar--square": "avatar--square",
  avatar__image: "avatar__image",
  avatar__initials: "avatar__fallback",
  "table-wrap": "table-wrap",
  table: "table",
}

/** Options every sheet renders with, on the site and in the editor. */
const sheetOptions = (origin: string | null) => ({
  keep: [...SITE_DRAWS],
  classes: SITE_CLASSES,
  // The links of the context are absolute: those to the site become paths, so they work on any host.
  ...(origin ? { origin } : {}),
})

/** The part of bbxlang a sheet needs; the site and the editor load different builds of it. */
export type SheetRenderer = Pick<typeof import("@bbxlang/html"), "render" | "renderView">

type Node = NonNullable<View["children"]>[number]

/**
 * What the site shows for a sheet. The components of the site get the `icon` of their tag already
 * drawn (SVG of bbxlang), so the browser never loads the icon set. Never throws: bbxlang recovers.
 */
export function drawSheet(bbx: SheetRenderer, source: string, data: Record<string, unknown>, origin: string | null): View {
  const view = bbx.renderView(source, data, sheetOptions(origin))
  const drawn = new Map<string, string>()
  const svg = (name: string) => {
    if (!drawn.has(name)) drawn.set(name, bbx.render("[icon name={{name}}]", { name }))
    return drawn.get(name)!
  }
  const visit = (node: Node): Node => {
    if (typeof node === "string") return node
    if (Array.isArray(node)) {
      const [tag, attrs, ...children] = node
      return [tag, attrs, ...children.map(visit)] as Node
    }
    const next = "children" in node && node.children ? { ...node, children: node.children.map(visit) } : node
    if (!("use" in next) || typeof next.props?.icon !== "string") return next as Node
    return { ...next, props: { ...next.props, icon: svg(next.props.icon) } } as Node
  }
  return view.children ? { ...view, children: view.children.map(visit) } : view
}

/** Origin of the public site, from a link of the context. */
export function contextOrigin(context: { edition?: { href?: string }; tournament?: { href?: string } }): string | null {
  const href = context.edition?.href ?? context.tournament?.href
  if (!href) return null
  try {
    return new URL(href).origin
  } catch {
    return null
  }
}
