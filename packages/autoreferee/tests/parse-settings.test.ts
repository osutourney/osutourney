import { describe, expect, it } from 'vitest';
import { parseMpSettingsReady } from '../src/irc/parse-settings.js';

describe('parseMpSettingsReady', () => {
  it('parses slots and infers teams', () => {
    const players = parseMpSettingsReady([
      'Slot 1  Ready https://osu.ppy.sh/u/10 PlayerOne',
      'Slot 9  Not Ready https://osu.ppy.sh/u/20 PlayerTwo',
    ].join('\n'));
    expect(players).toEqual([
      { slot: 1, ready: true, osuId: '10', username: 'PlayerOne', team: 'red', mods: [] },
      { slot: 9, ready: false, osuId: '20', username: 'PlayerTwo', team: 'blue', mods: [] },
    ]);
  });

  it('keeps names with spaces and counts "No Map" as not ready', () => {
    const players = parseMpSettingsReady([
      'Slot 1  No Map    https://osu.ppy.sh/u/10 Player One      [Team Blue / Hidden]',
      'Slot 2  Ready     https://osu.ppy.sh/u/20 [Clan] Two      ',
    ].join('\n'));
    expect(players.map(({ osuId, username, ready }) => ({ osuId, username, ready }))).toEqual([
      { osuId: '10', username: 'Player One', ready: false },
      { osuId: '20', username: '[Clan] Two', ready: true },
    ]);
    expect(players[0]).toMatchObject({ team: 'blue', mods: ['Hidden'] });
  });
});
