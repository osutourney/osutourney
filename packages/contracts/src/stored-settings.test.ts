import { describe, expect, it } from 'vitest';
import { lobbyList, readLobbySettings } from './lobby-settings.js';
import { patchedEditionSettings, readEditionSettings } from './stored-edition-settings.js';
import { patchedTournamentSettings, readTournamentSettings } from './stored-tournament-settings.js';

const readers = [readEditionSettings, readTournamentSettings];

describe('stored edition and tournament settings', () => {
  it('reads nothing from a row without an object', () => {
    for (const read of readers) {
      for (const value of [null, undefined, 'x', 3, [1]]) expect(read(value)).toEqual({});
    }
  });

  it('drops only the value that has the wrong shape and keeps unknown keys', () => {
    expect(readEditionSettings({ structure: 'double', eligibility: { maxPp: '900' }, extra: [1] }))
      .toEqual({ structure: undefined, eligibility: { maxPp: '900' }, extra: [1] });
    expect(readTournamentSettings({ icon: 3, colors: { primary: '#fff' }, extra: null }))
      .toEqual({ icon: undefined, colors: { primary: '#fff' }, extra: null });
  });

  it('keeps nulls, partial objects and unknown keys inside an object', () => {
    const stored = { structure: { pace: null, sections: [null] }, scheduleOptions: {}, appeals_open: null };
    expect(readEditionSettings(stored)).toEqual(stored);
  });

  it('keeps the legacy shapes that readers still accept', () => {
    const stored = {
      matchRules: 'x', match_rules: null, rosterRules: [], modulesSnapshot: 'on',
      staffRegistrationStartsAt: 1700000000000, defaultRoundDurationDays: '5',
      timezone: 5, teamSize: '4', players_per_side: '2', defaultMapSlots: ['NM1', 3],
    };
    expect(readEditionSettings(stored)).toEqual(stored);
    const tournament = { modules: 'off', background: 5, timezone: null, iconLibrary: 'x' };
    expect(readTournamentSettings(tournament)).toEqual(tournament);
  });

  it('keeps on a rewrite what the reader would ignore', () => {
    const stored = { structure: 'junk', extra: 1, timezone: 'UTC' };
    expect(patchedEditionSettings(stored, { timezone: null }))
      .toEqual({ structure: 'junk', extra: 1, timezone: null });
    expect(patchedTournamentSettings({ icon: 3 }, { language: 'en' })).toEqual({ icon: 3, language: 'en' });
    expect(patchedEditionSettings([1], { appeals_open: true })).toEqual({ appeals_open: true });
  });
});

describe('legacy lobby lists and numbers', () => {
  it('gives the whole list, bad elements included', () => {
    expect(lobbyList({ team_ids: [1, null, '2'] }, 'team_ids')).toEqual([1, null, '2']);
    expect(lobbyList({ team_ids: 'x' }, 'team_ids')).toBeUndefined();
    expect(lobbyList(null, 'referee_ids')).toBeUndefined();
  });

  it('keeps a numeric string cupo', () => {
    expect(readLobbySettings({ players_per_side: '2' }).players_per_side).toBe('2');
  });
});
