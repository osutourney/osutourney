import { asRecord } from '@osutourney/contracts/json';
import { readTournamentSettings } from '@osutourney/contracts/stored-tournament-settings';

export type TournamentLanguage = 'en' | 'es';

const read = (value: unknown): TournamentLanguage | null => (value === 'en' || value === 'es' ? value : null);

/**
 * Language chosen in the tournament settings, or null when each visitor sees their own. When
 * there is one, the public site and the dashboard use it whatever the URL says.
 */
export function readTournamentLanguage(settings: unknown): TournamentLanguage | null {
  const source = readTournamentSettings(settings);
  return read(source.language) ?? read(asRecord(source.i18n).language);
}

/** Language of a message with no reader at hand to ask, such as a Discord notice. */
export function noticeLanguage(settings: unknown): TournamentLanguage {
  return readTournamentLanguage(settings) ?? 'es';
}

const EDITION_STATUS_ES: Record<string, string> = {
  draft: 'borrador', registration: 'inscripción', screening: 'screening', assignment: 'asignación',
  active: 'en curso', completed: 'finalizada', archived: 'archivada',
};

/** Edition status inside a Discord sentence. English shows the stored value. */
export function editionStatusLabel(status: string, language: TournamentLanguage): string {
  return (language === 'es' ? EDITION_STATUS_ES[status] : undefined) ?? status;
}

/** A moment every Discord reader sees in their own language and zone. */
export function discordTimestamp(date: Date): string {
  return `<t:${Math.floor(date.getTime() / 1000)}:f>`;
}
