"use client"

import { FEEDBACK_STORAGE_KEY } from "@osutourney/ui"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { usePathname } from "next/navigation"
import {
  hemisphereFromTimezone,
  resolveSeasonSkin,
  seasonSkinPreferenceSchema,
  SEASON_IDS,
  type SeasonHemisphere,
  type SeasonId,
  type SeasonSkinPreference,
} from '@osutourney/contracts/seasonal-skin';
import { SeasonAtmosphere } from "@osutourney/ui"
import { seasonChromeAllowed } from "@/lib/season-chrome"

export { seasonChromeAllowed } from "@/lib/season-chrome"

export type Theme = "light" | "dark" | "system"

const THEME_STORAGE_KEY = "osutourney.web.theme"
const SEASON_STORAGE_KEY = "osutourney.web.seasonSkin"
const HEMISPHERE_STORAGE_KEY = "osutourney.web.seasonHemisphere"
const TZ_STORAGE_KEY = "osutourney.timezone"

type ThemeContextValue = {
  theme: Theme
  resolved: "light" | "dark"
  setTheme: (theme: Theme) => void
  seasonSkin: SeasonSkinPreference
  seasonHemisphere: SeasonHemisphere
  resolvedSeason: SeasonId | null
  setSeasonSkin: (value: SeasonSkinPreference) => void
  setSeasonHemisphere: (value: SeasonHemisphere) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function getSystemTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light"
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

function applyThemeClass(resolved: "light" | "dark") {
  const root = document.documentElement
  root.classList.toggle("dark", resolved === "dark")
  root.style.colorScheme = resolved
}

function applySeasonAttribute(season: SeasonId | null) {
  const root = document.documentElement
  if (season) root.setAttribute("data-season", season)
  else root.removeAttribute("data-season")
}

function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "dark"
  const stored = localStorage.getItem(THEME_STORAGE_KEY)
  return stored === "light" || stored === "dark" || stored === "system" ? stored : "dark"
}

function readStoredSeasonSkin(): SeasonSkinPreference {
  if (typeof window === "undefined") return "auto"
  const stored = localStorage.getItem(SEASON_STORAGE_KEY)
  const parsed = seasonSkinPreferenceSchema.safeParse(stored)
  return parsed.success ? parsed.data : "auto"
}

function readStoredHemisphere(): SeasonHemisphere {
  if (typeof window === "undefined") return "north"
  const stored = localStorage.getItem(HEMISPHERE_STORAGE_KEY)
  if (stored === "north" || stored === "south") return stored
  return hemisphereFromTimezone(localStorage.getItem(TZ_STORAGE_KEY))
}

function resolveActiveSeason(
  preference: SeasonSkinPreference,
  hemisphere: SeasonHemisphere,
): SeasonId | null {
  return resolveSeasonSkin(preference, { hemisphere })
}

/**
 * Inline script for `<head>` to avoid theme / season flash before hydration.
 * Kept in sync with {@link resolveSeasonSkin} month and festive-date buckets and
 * {@link seasonChromeAllowed} route gates.
 */
export const themeInitScript = `(function(){try{var tk=${JSON.stringify(THEME_STORAGE_KEY)};var sk=${JSON.stringify(SEASON_STORAGE_KEY)};var hk=${JSON.stringify(HEMISPHERE_STORAGE_KEY)};var zk=${JSON.stringify(TZ_STORAGE_KEY)};var t=localStorage.getItem(tk)||"dark";var d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;try{var f=JSON.parse(localStorage.getItem(${JSON.stringify(FEEDBACK_STORAGE_KEY)})||"{}");r.dataset.motion=f.motion==="minimal"?"minimal":"system";r.dataset.sound=f.sound==="off"?"off":"on";r.dataset.volume=f.volume||"medium"}catch(_f){r.dataset.motion="system"}r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";var path=location.pathname||"/";var segs=path.split("/").filter(Boolean);var rest=segs.length&&/^[a-z]{2}(-[A-Za-z]{2})?$/.test(segs[0])?"/"+segs.slice(1).join("/"):path;if(rest.length>1&&rest.charAt(rest.length-1)==="/")rest=rest.slice(0,-1);if(rest==="/dashboard"||rest.indexOf("/dashboard/")===0||rest.indexOf("/tournaments/")===0||rest==="/sheets"||rest.indexOf("/sheets/")===0){r.removeAttribute("data-season");return;}var pref=localStorage.getItem(sk)||"auto";if(pref==="off"){r.removeAttribute("data-season");return;}var season=pref;if(pref==="auto"){var m=new Date().getMonth();var north=["winter","winter","spring","spring","spring","summer","summer","summer","autumn","autumn","autumn","winter"][m];var hemi=localStorage.getItem(hk);if(hemi!=="north"&&hemi!=="south"){var tz=localStorage.getItem(zk)||"";hemi=/^(Australia\\/|Pacific\\/(Auckland|Chatham|Fiji)|Antarctica\\/|America\\/(Sao_Paulo|Argentina\\/|Santiago|Montevideo)|Africa\\/Johannesburg)/.test(tz)?"south":"north";}var inv={spring:"autumn",summer:"winter",autumn:"spring",winter:"summer"};season=hemi==="south"?inv[north]:north;var n=new Date(),md=(n.getMonth()+1)*100+n.getDate();if(md>=1020&&md<=1101)season="halloween";else if(md>=1201||md<=106)season="christmas";}if(${JSON.stringify(SEASON_IDS)}.indexOf(season)>=0)r.setAttribute("data-season",season);else r.removeAttribute("data-season");}catch(_e){/* private mode / blocked storage */}})();`

export function ThemeProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const seasonOnThisPage = seasonChromeAllowed(pathname)
  // The server does not know what this browser stored, so the first render uses the defaults
  // (the head script has already painted the right theme) and the stored choices come after.
  const [loaded, setLoaded] = useState(false)
  const [theme, setThemeState] = useState<Theme>("dark")
  const [resolved, setResolved] = useState<"light" | "dark">("dark")
  const [seasonSkin, setSeasonSkinState] = useState<SeasonSkinPreference>("auto")
  const [seasonHemisphere, setSeasonHemisphereState] = useState<SeasonHemisphere>("north")
  const [resolvedSeason, setResolvedSeason] = useState<SeasonId | null>(null)

  useEffect(() => {
    setThemeState(readStoredTheme())
    setSeasonSkinState(readStoredSeasonSkin())
    setSeasonHemisphereState(readStoredHemisphere())
    setLoaded(true)
  }, [])

  useEffect(() => {
    if (!loaded) return
    const next = theme === "system" ? getSystemTheme() : theme
    setResolved(next)
    applyThemeClass(next)

    if (theme !== "system") return

    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const onChange = () => {
      const sys = getSystemTheme()
      setResolved(sys)
      applyThemeClass(sys)
    }
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [loaded, theme])

  useEffect(() => {
    if (!loaded) return
    const next = resolveActiveSeason(seasonSkin, seasonHemisphere)
    setResolvedSeason(next)
    applySeasonAttribute(seasonOnThisPage ? next : null)
  }, [loaded, seasonSkin, seasonHemisphere, seasonOnThisPage])

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next)
    localStorage.setItem(THEME_STORAGE_KEY, next)
  }, [])

  const setSeasonSkin = useCallback((next: SeasonSkinPreference) => {
    setSeasonSkinState(next)
    localStorage.setItem(SEASON_STORAGE_KEY, next)
  }, [])

  const setSeasonHemisphere = useCallback((next: SeasonHemisphere) => {
    setSeasonHemisphereState(next)
    localStorage.setItem(HEMISPHERE_STORAGE_KEY, next)
  }, [])

  const value = useMemo(
    () => ({
      theme,
      resolved,
      setTheme,
      seasonSkin,
      seasonHemisphere,
      resolvedSeason,
      setSeasonSkin,
      setSeasonHemisphere,
    }),
    [
      theme,
      resolved,
      setTheme,
      seasonSkin,
      seasonHemisphere,
      resolvedSeason,
      setSeasonSkin,
      setSeasonHemisphere,
    ],
  )

  return (
    <ThemeContext.Provider value={value}>
      <SeasonAtmosphere season={seasonOnThisPage ? resolvedSeason : null} />
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider")
  return ctx
}

/** @deprecated use THEME_STORAGE_KEY via theme provider; kept for any legacy imports */
export const STORAGE_KEY = THEME_STORAGE_KEY
