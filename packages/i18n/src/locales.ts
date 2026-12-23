import enCommon from "./locales/en/common.json"
import esCommon from "./locales/es/common.json"

import enAuth from "./locales/en/auth.json"
import esAuth from "./locales/es/auth.json"

import enDashboardShared from "./locales/en/dashboard-shared.json"
import esDashboardShared from "./locales/es/dashboard-shared.json"
import enSite from "./locales/en/site.json"
import esSite from "./locales/es/site.json"

export const locales = ["en", "es"] as const
export type Locale = (typeof locales)[number]
export const defaultLocale: Locale = "es"

export const localeNativeNames: Record<Locale, string> = {
  en: "English",
  es: "Español",
}

type Messages = Record<string, unknown>

/** `dashboard` starts with what public pages use; `@osutourney/i18n/dashboard` adds the rest. */
export const resources = {
  en: { common: enCommon, auth: enAuth, site: enSite, dashboard: enDashboardShared as Messages },
  es: { common: esCommon, auth: esAuth, site: esSite, dashboard: esDashboardShared as Messages },
}

const isMessages = (value: unknown): value is Messages => typeof value === "object" && value !== null

/** Sections may live in both files (`tournament.filters` is shared, the rest of `tournament` is not). */
function mergeMessages(base: Messages, extra: Messages): Messages {
  const out = { ...base }
  for (const [key, value] of Object.entries(extra)) {
    const current = out[key]
    out[key] = isMessages(current) && isMessages(value) ? mergeMessages(current, value) : value
  }
  return out
}

export function addDashboardMessages(messages: Record<Locale, Messages>) {
  for (const locale of locales) {
    resources[locale].dashboard = mergeMessages(resources[locale].dashboard, messages[locale])
  }
}

export type SiteMessages = typeof enSite
export type CommonMessages = typeof enCommon

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value)
}

/** Swap the locale segment in an app pathname (`/{lng}/...`). */
export function replaceLocaleInPath(pathname: string, code: Locale): string {
  const parts = pathname.split("/")
  if (parts.length > 1 && isLocale(parts[1] ?? "")) {
    parts[1] = code
    return parts.join("/") || `/${code}`
  }
  return `/${code}${pathname.startsWith("/") ? pathname : `/${pathname}`}`
}
