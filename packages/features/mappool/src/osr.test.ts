import { describe, expect, it } from 'vitest';
import { osrAccuracy, osrMods, parseOsr } from './osr.js';
import { osrFile } from './osr.fixture.js';

describe('osr header', () => {
  it('reads what a replay says about itself', () => {
    const replay = parseOsr(osrFile({ player: 'Ñandú', n300: 90, n100: 9, miss: 1, mods: (1 << 3) | (1 << 6) | (1 << 9) }));
    expect(replay).toMatchObject({ mode: 0, player: 'Ñandú', score: 123456, maxCombo: 321, perfect: false });
    expect(replay.playedAt.toISOString()).toBe('2027-01-02T03:04:05.000Z');
    expect(osrMods(replay.mods)).toEqual(['HD', 'NC']);
    expect(osrAccuracy(replay)).toBe(93);
  });

  it('computes accuracy per mode', () => {
    const counts = { n300: 8, n100: 2, n50: 0, geki: 0, katu: 0, miss: 0 };
    expect(osrAccuracy({ mode: 1, ...counts })).toBe(90);
    expect(osrAccuracy({ mode: 2, ...counts })).toBe(100);
    expect(osrAccuracy({ mode: 3, ...counts })).toBe(86.67);
  });

  it('refuses anything else, cut files included', () => {
    const file = osrFile({});
    for (const bad of [Buffer.from('not a replay'), file.subarray(0, 40), Buffer.alloc(0)]) {
      expect(() => parseOsr(bad)).toThrow('not an osu! replay');
    }
  });
});
