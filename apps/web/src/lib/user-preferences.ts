import type { AuthUser } from "@osutourney/api-client"
import type { SeasonHemisphere, SeasonSkinPreference } from '@osutourney/contracts/seasonal-skin';
import type { Theme } from "@/components/theme-provider"

export const TIMEZONE_STORAGE_KEY = "osutourney.timezone"

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark" || value === "system"
}

function isSeasonSkin(value: unknown): value is SeasonSkinPreference {
  return (
    value === "auto" ||
    value === "off" ||
    value === "spring" ||
    value === "summer" ||
    value === "autumn" ||
    value === "winter"
  )
}

function isHemisphere(value: unknown): value is SeasonHemisphere {
  return value === "north" || value === "south"
}

function preferencesOf(user: AuthUser): Record<string, unknown> | null {
  const profile = user.profile
  if (!profile || typeof profile !== "object") return null
  const preferences = (profile as Record<string, unknown>).preferences
  if (!preferences || typeof preferences !== "object") return null
  return preferences as Record<string, unknown>
}

/** Theme persisted server-side in `profile.preferences.theme`, if any. */
export function readServerTheme(user: AuthUser): Theme | null {
  const preferences = preferencesOf(user)
  if (!preferences) return null
  return isTheme(preferences.theme) ? preferences.theme : null
}

/** Seasonal skin preference from `profile.preferences.seasonSkin`. */
export function readServerSeasonSkin(user: AuthUser): SeasonSkinPreference | null {
  const preferences = preferencesOf(user)
  if (!preferences) return null
  return isSeasonSkin(preferences.seasonSkin) ? preferences.seasonSkin : null
}

/** Hemisphere preference from `profile.preferences.seasonHemisphere`. */
export function readServerSeasonHemisphere(user: AuthUser): SeasonHemisphere | null {
  const preferences = preferencesOf(user)
  if (!preferences) return null
  return isHemisphere(preferences.seasonHemisphere) ? preferences.seasonHemisphere : null
}
