import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MOD_MULTIPLIERS,
  applyModMultipliers,
  banchoMpWinCondition,
  normalizeModList,
  rankingMetricFromWinCondition,
  rankingValueFromPlayerLine,
  storedAccuracyPercent,
  validateFmRules,
} from './mod-score.js';

describe('applyModMultipliers', () => {
  it('leaves NM score unchanged', () => {
    expect(applyModMultipliers(1_000_000, [])).toBe(1_000_000);
  });

  it('multiplies HD then HR as product', () => {
    const raw = 1_000_000;
    const expected = Math.round(raw * 1.06 * 1.12);
    expect(applyModMultipliers(raw, ['HD', 'HR'])).toBe(expected);
  });

  it('normalizes aliases', () => {
    expect(normalizeModList(['Hidden', 'HardRock'])).toEqual(['HD', 'HR']);
    expect(applyModMultipliers(100, ['Hidden'], { HD: 2 })).toBe(200);
  });

  it('uses custom multipliers over defaults', () => {
    expect(applyModMultipliers(100, ['FL'], { ...DEFAULT_MOD_MULTIPLIERS, FL: 1.5 })).toBe(150);
  });
});

describe('rankingValueFromPlayerLine', () => {
  it('returns 0 when metric missing for any WC', () => {
    expect(rankingValueFromPlayerLine('score', {})).toBe(0);
    expect(rankingValueFromPlayerLine('accuracy', {})).toBe(0);
    expect(rankingValueFromPlayerLine('combo', {})).toBe(0);
  });
});

describe('ScoreV2 aliases', () => {
  it('maps edition and Bancho spellings', () => {
    expect(rankingMetricFromWinCondition('score_v2')).toBe('scorev2');
    expect(rankingMetricFromWinCondition('ScoreV2')).toBe('scorev2');
    expect(banchoMpWinCondition('score_v2')).toBe('ScoreV2');
    expect(banchoMpWinCondition('score')).toBe('Score');
  });
});

describe('validateFmRules', () => {
  it('passes when groups satisfied', () => {
    const result = validateFmRules(
      [{ mods: ['HD', 'HR'] }, { mods: ['HD'] }, { mods: [] }],
      {
        scope: 'lobby',
        requiredGroups: [
          { anyOf: [['HD', 'HR']], count: 1 },
          { anyOf: [['HD'], []], count: 1 },
        ],
      },
    );
    expect(result.ok).toBe(true);
  });

  it('fails when required combination missing', () => {
    const result = validateFmRules(
      [{ mods: ['HD'] }, { mods: ['HD'] }],
      {
        scope: 'lobby',
        requiredGroups: [{ anyOf: [['HD', 'HR']], count: 1 }],
      },
    );
    expect(result.ok).toBe(false);
    expect(result.detail).toMatch(/FM need/);
  });
});

describe('storedAccuracyPercent', () => {
  it('reads every unit the column has held as a percent', () => {
    expect(storedAccuracyPercent(973_400)).toBeCloseTo(97.34);
    expect(storedAccuracyPercent(9_734)).toBeCloseTo(97.34);
    expect(storedAccuracyPercent(97)).toBe(97);
    expect(storedAccuracyPercent(0.9734)).toBeCloseTo(97.34);
    expect(storedAccuracyPercent(1_000_000)).toBe(100);
    expect(storedAccuracyPercent(null)).toBeNull();
  });

  it('ranks scores of different origin on one scale', () => {
    expect(rankingValueFromPlayerLine('accuracy', { accuracy: 973_400 }))
      .toBe(rankingValueFromPlayerLine('accuracy', { accuracy: 0.9734 }));
  });
});

describe('rounding of adjusted scores', () => {
  it('rounds down', () => {
    expect(applyModMultipliers(101, ['EZ'], { EZ: 1.5 })).toBe(151);
  });

  it('keeps a whole result that float math leaves just below', () => {
    expect(applyModMultipliers(650_000, ['EZ'], { EZ: 1.4 })).toBe(910_000);
  });
});
