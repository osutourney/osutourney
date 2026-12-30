import {
  resolveSeasonSkin,
  seasonSkinPreferenceSchema,
  type SeasonId,
} from '@osutourney/contracts/seasonal-skin';

const SEASON_STORAGE_KEY = "osutourney.web.seasonSkin"

const HEMISPHERE_STORAGE_KEY = "osutourney.web.seasonHemisphere"

/** The season this browser storage asks for, resolved like the web does. */
export function resolveSeasonFromStorage(): SeasonId | null {
  try {
    const pref = seasonSkinPreferenceSchema.safeParse(localStorage.getItem(SEASON_STORAGE_KEY))
    const hemisphere = localStorage.getItem(HEMISPHERE_STORAGE_KEY) === "south" ? "south" : "north"
    return resolveSeasonSkin(pref.success ? pref.data : "auto", { hemisphere })
  } catch {
    // Blocked storage: no atmosphere.
    return null
  }
}
