import { resources, type Locale } from "./locales"

/** Site catalog namespaces a bbxlang sheet reads as `{{t.<namespace>.<key>}}`. */
export const SHEET_NAMESPACES = [
  "edition",
  "common",
  "screening",
  "ladderBoard",
  "auth",
  "nav",
  "status",
  "tournaments",
] as const

export type SheetMessages = Record<string, unknown>

type Obj = Record<string, unknown>
const isObj = (value: unknown): value is Obj =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value)

function deepMerge(base: Obj, over: Obj): Obj {
  const out: Obj = { ...base }
  for (const [key, value] of Object.entries(over)) {
    out[key] = isObj(value) && isObj(base[key]) ? deepMerge(base[key] as Obj, value) : value
  }
  return out
}

/**
 * The `t` block of a sheet: the site catalog of `lng`, English where a key is missing.
 * The site renders with it, and `GET /bbx/messages` publishes it for outside renderers.
 */
export function sheetMessages(lng: string): SheetMessages {
  const locale: Locale = lng === "en" ? "en" : "es"
  const out: Obj = {}
  for (const ns of SHEET_NAMESPACES) {
    const en = (resources.en.site as Obj)[ns]
    const local = (resources[locale].site as Obj)[ns]
    out[ns] = deepMerge(isObj(en) ? en : {}, isObj(local) ? local : {})
  }
  return out
}
