import { describe, expect, it } from 'vitest';
import { storedPp } from './division-assignment.js';
import { divisionRuleImpact } from './division-impact.js';

const division = { id: 1, name: 'A', eligibility_rules: { minRank: 1, maxRank: 5000 } } as never;

describe('divisionRuleImpact', () => {
  const entries = [{ rank: 100, performance: 9000 }, { rank: 4000, performance: 3000 }, { rank: 90_000 }];

  it('counts only entries that fitted and stop fitting', () => {
    expect(divisionRuleImpact(division, {}, { maxRank: 2000 }, entries)).toBe(1);
    expect(divisionRuleImpact(division, {}, { maxPerformance: 5000 }, entries)).toBe(1);
    expect(divisionRuleImpact(division, {}, {}, entries)).toBe(0);
  });
});

describe('storedPp', () => {
  it('reads saved PP and never invents it from other fields', () => {
    expect(storedPp({ pp: 7000 })).toBe(7000);
    expect(storedPp({ performance: '6500' })).toBe(6500);
    expect(storedPp({ rank: 300 })).toBeNull();
    expect(storedPp(null)).toBeNull();
  });
});
