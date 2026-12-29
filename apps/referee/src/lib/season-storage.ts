import { type SeasonAtmosphereId } from '@osutourney/ui';

const SEASON_STORAGE_KEY = "osutourney.web.seasonSkin"

const HEMISPHERE_STORAGE_KEY = "osutourney.web.seasonHemisphere"

/** Resolve preferred season from storage (same buckets as web ThemeProvider). */
export function resolveSeasonFromStorage(): SeasonAtmosphereId | null {
  try {
    const pref = localStorage.getItem(SEASON_STORAGE_KEY) || "auto"
    if (pref === "off") return null
    let season = pref
    if (pref === "auto") {
      const month = new Date().getMonth()
      const north = [
        "winter",
        "winter",
        "spring",
        "spring",
        "spring",
        "summer",
        "summer",
        "summer",
        "autumn",
        "autumn",
        "autumn",
        "winter",
      ][month]!
      const hemi = localStorage.getItem(HEMISPHERE_STORAGE_KEY) === "south" ? "south" : "north"
      const invert: Record<string, string> = {
        spring: "autumn",
        summer: "winter",
        autumn: "spring",
        winter: "summer",
      }
      season = hemi === "south" ? invert[north]! : north
    }
    if (season === "spring" || season === "summer" || season === "autumn" || season === "winter") {
      return season
    }
    return null
  } catch {
    return null
  }
}
