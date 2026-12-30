import type { SeasonId } from "@osutourney/contracts/seasonal-skin"
import type { ThemeChoice } from "@osutourney/ui"
import { useEffect, useMemo, useState } from "react"
import { createTranslator, type RefereeLocale } from "../../lib/i18n"
import { resolveSeasonFromStorage } from "../../lib/season-storage"

const THEME_STORAGE_KEY = "osutourney.referee.theme"

function applyTheme(choice: ThemeChoice) {
  const isDark =
    choice === "dark" ||
    (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  const root = document.documentElement
  root.classList.toggle("dark", isDark)
  root.style.colorScheme = isDark ? "dark" : "light"
}

/** Locale, theme and seasonal chrome. `onHome` is true on the staff home entry only. */
export function useAppPreferences(onHome: boolean) {
  const [locale, setLocale] = useState<RefereeLocale>("es")
  const [theme, setTheme] = useState<ThemeChoice>(() => {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    return stored === "light" || stored === "dark" || stored === "system" ? stored : "system"
  })
  const [seasonPref, setSeasonPref] = useState<SeasonId | null>(() =>
    resolveSeasonFromStorage(),
  )
  const t = useMemo(() => createTranslator(locale), [locale])

  /** Seasonal chrome only on the staff home entry — not inside editions / match tabs. */
  const seasonOnHome = onHome ? seasonPref : null

  useEffect(() => {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
    applyTheme(theme)
    setSeasonPref(resolveSeasonFromStorage())
    if (theme !== "system") return
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const onChange = () => applyTheme("system")
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [theme])

  useEffect(() => {
    const root = document.documentElement
    if (seasonOnHome) {
      root.setAttribute("data-season", seasonOnHome)
      return
    }
    root.removeAttribute("data-season")
  }, [seasonOnHome])

  return { locale, setLocale, theme, setTheme, t, seasonOnHome }
}
