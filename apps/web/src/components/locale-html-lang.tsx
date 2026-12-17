"use client"

import { resolveLocale } from "@osutourney/i18n"
import { useEffect } from "react"

export function LocaleHtmlLang({ lng }: { lng: string }) {
  useEffect(() => {
    document.documentElement.lang = resolveLocale(lng)
  }, [lng])
  return null
}
