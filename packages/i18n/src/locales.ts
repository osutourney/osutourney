import enCommon from "./locales/en/common.json"
import esCommon from "./locales/es/common.json"

import enAuth from "./locales/en/auth.json"
import esAuth from "./locales/es/auth.json"

import enDashboard from "./locales/en/dashboard.json"
import esDashboard from "./locales/es/dashboard.json"
import enSite from "./locales/en/site.json"
import esSite from "./locales/es/site.json"

export const locales = ["en", "es"] as const
export type Locale = (typeof locales)[number]
export const defaultLocale: Locale = "es"

export const localeNativeNames: Record<Locale, string> = {
  en: "English",
  es: "Español",
}

export const resources = {
  en: { common: enCommon, auth: enAuth, site: enSite, dashboard: enDashboard },
  es: { common: esCommon, auth: esAuth, site: esSite, dashboard: esDashboard },
} as const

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
