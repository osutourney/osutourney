import { asRecord } from './json.js';

export type TournamentLanguage = 'en' | 'es';

const read = (value: unknown): TournamentLanguage | null => (value === 'en' || value === 'es' ? value : null);

/**
 * Language chosen in the tournament settings, or null when each visitor sees their own. When
 * there is one, the public site and the dashboard use it whatever the URL says.
 */
export function readTournamentLanguage(settings: unknown): TournamentLanguage | null {
  const source = asRecord(settings);
  return read(source.language) ?? read(asRecord(source.i18n).language);
}
