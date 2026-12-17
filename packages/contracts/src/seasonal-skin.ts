import { z } from 'zod';

/** Meteorological seasons — predictable month buckets (not solstice/equinox). */
export const SEASON_IDS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type SeasonId = (typeof SEASON_IDS)[number];

export const seasonHemisphereSchema = z.enum(['north', 'south']);
export type SeasonHemisphere = z.infer<typeof seasonHemisphereSchema>;

/** `auto` follows the calendar; `off` disables the skin; otherwise force one season. */
export const seasonSkinPreferenceSchema = z.enum(['auto', 'off', ...SEASON_IDS]);
export type SeasonSkinPreference = z.infer<typeof seasonSkinPreferenceSchema>;

const NORTH_BY_MONTH: SeasonId[] = [
  'winter', 'winter',
  'spring', 'spring', 'spring',
  'summer', 'summer', 'summer',
  'autumn', 'autumn', 'autumn',
  'winter',
];

/** Timezone prefixes that imply southern meteorological seasons when preference is `auto`. */
const SOUTHERN_TZ_PREFIXES = [
  'Australia/',
  'Pacific/Auckland',
  'Pacific/Chatham',
  'Pacific/Fiji',
  'Pacific/Tongatapu',
  'Pacific/Enderbury',
  'Pacific/Apia',
  'Antarctica/',
  'Indian/Mauritius',
  'Indian/Reunion',
  'Africa/Johannesburg',
  'Africa/Windhoek',
  'America/Sao_Paulo',
  'America/Argentina/',
  'America/Santiago',
  'America/Punta_Arenas',
  'America/Asuncion',
  'America/Montevideo',
  'America/Noronha',
  'Atlantic/Stanley',
] as const;

export function hemisphereFromTimezone(timeZone: string | null | undefined): SeasonHemisphere {
  const tz = (timeZone ?? '').trim();
  if (!tz) return 'north';
  for (const prefix of SOUTHERN_TZ_PREFIXES) {
    if (tz === prefix || tz.startsWith(prefix)) return 'south';
  }
  return 'north';
}

/** Month is 1–12. Southern hemisphere inverts the northern meteorological map. */
export function detectSeason(
  date: Date = new Date(),
  hemisphere: SeasonHemisphere = 'north',
): SeasonId {
  const month = date.getMonth(); // 0–11
  const north = NORTH_BY_MONTH[month] ?? 'winter';
  if (hemisphere === 'north') return north;
  const invert: Record<SeasonId, SeasonId> = {
    spring: 'autumn',
    summer: 'winter',
    autumn: 'spring',
    winter: 'summer',
  };
  return invert[north];
}

/**
 * Resolves the active season skin.
 * Returns `null` when the skin is off (no `data-season` attribute).
 */
export function resolveSeasonSkin(
  preference: SeasonSkinPreference,
  options?: {
    date?: Date;
    hemisphere?: SeasonHemisphere;
    /** When set and hemisphere is omitted, used to pick north/south for `auto`. */
    timeZone?: string | null;
  },
): SeasonId | null {
  if (preference === 'off') return null;
  if (preference !== 'auto') return preference;
  const hemisphere =
    options?.hemisphere ?? hemisphereFromTimezone(options?.timeZone);
  return detectSeason(options?.date ?? new Date(), hemisphere);
}
