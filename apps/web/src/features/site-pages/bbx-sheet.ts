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

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * Links of the context are absolute (`https://site/es/…`). On the site they become
 * paths, so they work on any host (dev, staging) and lose bbxlang's `rel="nofollow"`,
 * which is meant for outside links.
 */
export function localizeHrefs(html: string, origin: string | null): string {
  let out = html
  if (origin) out = out.replace(new RegExp(`href="${escapeRegExp(origin)}(/[^"]*)?"`, "g"), (_m, path) => `href="${path || "/"}"`)
  return out.replace(/<a ([^>]*?)href="(\/[^"]*)"([^>]*)>/g, (_m, before: string, href: string, after: string) => {
    const attrs = `${before}${after}`.replace(/\s*rel="nofollow noopener noreferrer"/, "")
    return `<a ${attrs.trim() ? `${attrs.trim()} ` : ""}href="${href}">`
  })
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
