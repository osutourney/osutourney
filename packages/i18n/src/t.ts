import { defaultLocale, isLocale, resources, type Locale } from "./locales"

type Dict = Record<string, unknown>
type Namespace = "site" | "auth" | "common" | "dashboard"

function dig(obj: Dict, path: string): string | undefined {
  const parts = path.split(".")
  let cur: unknown = obj
  for (const part of parts) {
    if (!cur || typeof cur !== "object") return undefined
    cur = (cur as Dict)[part]
  }
  return typeof cur === "string" ? cur : undefined
}

export function resolveLocale(value: string | undefined | null): Locale {
  if (value && isLocale(value)) return value
  return defaultLocale
}

function lookup(locale: Locale, ns: Namespace, key: string): string | undefined {
  const localeBag = resources[locale] as Record<string, Dict>
  const bag =
    (localeBag[ns] as Dict | undefined) ??
    (ns === "dashboard" ? (resources.en as Record<string, Dict>).dashboard : undefined)
  if (!bag) return undefined
  return dig(bag, key)
}

/**
 * Nested key lookup with English fallback.
 * - `t(lng, "nav.home")` → site
 * - `t(lng, "auth:linkOsu")` → auth namespace
 * - `t(lng, "common:demo.title")` → common namespace
 */
export function t(lng: string, key: string, vars?: Record<string, string | number>): string {
  const locale = resolveLocale(lng)
  let ns: Namespace = "site"
  let path = key
  const colon = key.indexOf(":")
  if (colon > 0) {
    const maybe = key.slice(0, colon)
    if (maybe === "site" || maybe === "auth" || maybe === "common" || maybe === "dashboard") {
      ns = maybe
      path = key.slice(colon + 1)
    }
  }
  const primary = lookup(locale, ns, path)
  const fallback = lookup("en", ns, path)
  let out = primary ?? fallback ?? key
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      const value = String(v)
      // Support both `{count}` and i18next-style `{{count}}`.
      out = out.replaceAll(`{{${k}}}`, value).replaceAll(`{${k}}`, value)
    }
  }
  return out
}

export function localeLabel(lng: string): string {
  return t(lng, "localeName")
}
