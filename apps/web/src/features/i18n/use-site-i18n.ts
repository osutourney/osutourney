"use client"

import { useCallback, useMemo } from "react"
import { t, type Locale } from "@osutourney/i18n"
import { useEffectiveLocale } from "./tournament-locale"

/**
 * Site translator. The locale configured on the tournament wins; the `lng`
 * URL segment is only a fallback for routes outside a tournament.
 */
export function useSiteI18n(lngProp?: string) {
  const lng = useEffectiveLocale(lngProp)

  const translate = useCallback(
    (key: string, vars?: Record<string, string | number>) => t(lng, key, vars),
    [lng],
  )

  return useMemo(
    () => ({
      lng: lng as Locale,
      t: translate,
    }),
    [lng, translate],
  )
}
