import { describe, expect, it } from 'vitest';
import { noticeLanguage, readTournamentLanguage } from './tournament-language.js';

describe('readTournamentLanguage', () => {
  it('reads the language chosen in settings, also from the old nested place', () => {
    expect(readTournamentLanguage({ language: 'en' })).toBe('en');
    expect(readTournamentLanguage({ i18n: { language: 'es' } })).toBe('es');
    expect(readTournamentLanguage({ language: 'es', i18n: { language: 'en' } })).toBe('es');
  });

  it('is null when each visitor sees their own', () => {
    for (const settings of [null, undefined, {}, { language: null }, { language: 'auto' }, { language: 'fr' }]) {
      expect(readTournamentLanguage(settings)).toBeNull();
    }
  });
});

describe('noticeLanguage', () => {
  it('falls back to the default language of the platform', () => {
    expect([noticeLanguage({ language: 'en' }), noticeLanguage({ language: null }), noticeLanguage(undefined)])
      .toEqual(['en', 'es', 'es']);
  });
});
