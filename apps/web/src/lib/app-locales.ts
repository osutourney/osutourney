import { localeNativeNames, locales, type Locale } from "@osutourney/i18n"

export const APP_LOCALE_LABELS: Record<Locale, string> = localeNativeNames

/** ISO 3166-1 alpha-2 region used for flag CDN images (not emoji). */
export const APP_LOCALE_REGION: Record<Locale, string> = {
  en: "us",
  es: "mx",
}

export const APP_LOCALE_OPTIONS = locales.map((code) => ({
  code,
  label: APP_LOCALE_LABELS[code],
  region: APP_LOCALE_REGION[code],
}))

export { replaceLocaleInPath } from "@osutourney/i18n"
