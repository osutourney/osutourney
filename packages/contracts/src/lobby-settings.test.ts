import { describe, expect, it } from 'vitest';
import { readLobbySettings } from './lobby-settings.js';

describe('readLobbySettings', () => {
  it('drops only the value that has the wrong shape', () => {
    expect(readLobbySettings({ team_ids: 'nope', mappool_id: 3, extra: 1 }))
      .toEqual({ team_ids: undefined, mappool_id: 3, extra: 1 });
  });

  it('reads nothing from a row without an object', () => {
    for (const value of [null, undefined, 'x', [1]]) expect(readLobbySettings(value)).toEqual({});
  });
});
