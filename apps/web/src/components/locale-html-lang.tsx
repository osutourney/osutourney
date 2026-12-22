"use client"

import { useEffect } from "react"
import { useEffectiveLocale } from "@/features/i18n/tournament-locale"

/** `<html lang>`, which date and number helpers also read: the tournament language wins over the URL. */
export function LocaleHtmlLang({ lng }: { lng: string }) {
  const locale = useEffectiveLocale(lng)
  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])
  return null
}
