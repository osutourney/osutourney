import {
  THEME_COLOR_KEYS,
  pickThemeColors,
  themeColorsSchema,
  type ThemeColorKey,
} from '@osutourney/contracts/branding';
import { siteFontSchema, type SiteFont } from '@osutourney/contracts/site-theme';
import { readTournamentSettings as readStoredTournamentSettings } from "@osutourney/contracts/stored-tournament-settings"

type Bag = Record<string, unknown>

/** Form state: empty string means "use the platform default". */
export type BrandingDraft = {
  font: SiteFont
  colors: Record<ThemeColorKey, string>
}

export const COLOR_GROUPS: Array<{ id: "brand" | "surfaces" | "text" | "status"; keys: ThemeColorKey[] }> = [
  { id: "brand", keys: ["primary", "secondary", "accent", "link"] },
  { id: "surfaces", keys: ["background", "surface", "sidebar", "border"] },
  { id: "text", keys: ["text", "heading", "muted"] },
  { id: "status", keys: ["success", "warning", "danger"] },
]

export function emptyColors(): Record<ThemeColorKey, string> {
  return Object.fromEntries(THEME_COLOR_KEYS.map((key) => [key, ""])) as Record<ThemeColorKey, string>
}

export function draftFromTournament(tournament: Bag | undefined): BrandingDraft {
  const settings = readStoredTournamentSettings(tournament?.settings)
  const palette = pickThemeColors(settings.colors)
  const font = siteFontSchema.safeParse((settings.theme as Bag | undefined)?.font)
  return { font: font.success ? font.data : "default", colors: { ...emptyColors(), ...palette } as Record<ThemeColorKey, string> }
}

export type BrandingPatch = {
  font: SiteFont
  colors: Record<string, string>
}

/** Only filled colors are sent; the API replaces the palette so omitted keys are cleared. */
export function patchFromDraft(draft: BrandingDraft): BrandingPatch {
  return {
    font: draft.font,
    colors: Object.fromEntries(
      THEME_COLOR_KEYS.map((key) => [key, draft.colors[key].trim()] as const).filter(([, value]) => value),
    ),
  }
}

export type BrandingErrors = { colors: ThemeColorKey[] }

export function validateDraft(draft: BrandingDraft): BrandingErrors {
  return {
    colors: THEME_COLOR_KEYS.filter(
      (key) => draft.colors[key].trim() !== "" && !themeColorsSchema.shape[key].safeParse(draft.colors[key].trim()).success,
    ),
  }
}

export function hasErrors(errors: BrandingErrors): boolean {
  return errors.colors.length > 0
}
