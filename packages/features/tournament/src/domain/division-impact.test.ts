import { describe, expect, it } from 'vitest';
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
