import { describe, expect, it } from 'vitest';
import {
  applyModMultipliers,
  validateFmRules,
} from '../src/score/mod-score.js';

describe('applyModMultipliers', () => {
  it('products HD×HR', () => {
    expect(applyModMultipliers(1_000_000, ['HD', 'HR'])).toBe(Math.round(1_000_000 * 1.06 * 1.12));
  });

  it('a combination replaces its mods', () => {
    const multipliers = { EZ: 1.5, HD: 1.1, HDEZ: 2, FL: 3 };
    expect(applyModMultipliers(100, ['EZ', 'HD', 'FL'], multipliers)).toBe(600);
    expect(applyModMultipliers(100, ['EZ'], multipliers)).toBe(150);
  });
});

describe('validateFmRules', () => {
  it('counts mods per team, with the weight of each combination', () => {
    // Draft Showdown: 3 mods per team, HDHR and EZHD count 2.
    const rules = { scope: 'per_team' as const, requiredGroups: [], minMods: 3, modWeights: { HDHR: 2, EZHD: 2 } };
    const team = (...mods: string[][]) => mods.map((list) => ({ mods: list, team: 'red' }));
    expect(validateFmRules(team(['Hidden', 'HardRock'], ['HD'], []), rules).ok).toBe(true);
    expect(validateFmRules(team(['HD'], ['HR'], ['NF']), rules)).toMatchObject({ ok: false, detail: 'team red: FM need 3 mods, have 2' });
  });

  it('ignores a forced NF and the team of the slot when it looks for "HD only"', () => {
    const rules = { scope: 'lobby' as const, requiredGroups: [{ anyOf: [['HD']], count: 1 }] };
    expect(validateFmRules([{ mods: ['Team Red', 'Hidden', 'NoFail'] }], rules).ok).toBe(true);
    expect(validateFmRules([{ mods: ['HD', 'HR'] }], rules).ok).toBe(false);
  });

  it('requires HD-family + HR-family for duos', () => {
    const rules = {
      scope: 'lobby' as const,
      requiredGroups: [
        { anyOf: [['HD'], ['EZ'], ['EZ', 'HD']], count: 1 },
        { anyOf: [['HR'], ['HR', 'HD']], count: 1 },
      ],
    };
    expect(validateFmRules(
      [{ mods: ['HD'] }, { mods: ['HR'] }],
      rules,
    ).ok).toBe(true);
    expect(validateFmRules(
      [{ mods: ['HD'] }, { mods: ['HD'] }],
      rules,
    ).ok).toBe(false);
  });
});
