import { describe, expect, it } from 'vitest';
import {
  bracketRoundCodes,
  capacityFromEnabledCodes,
  planDivisionRounds,
} from './round-templates.js';

describe('bracketRoundCodes', () => {
  it('sizes the bracket from the capacity', () => {
    expect(bracketRoundCodes(2)).toEqual(['f']);
    expect(bracketRoundCodes(4)).toEqual(['sf', 'f']);
    expect(bracketRoundCodes(8)).toEqual(['qf', 'sf', 'f']);
    expect(bracketRoundCodes(12)).toEqual(['ro16', 'qf', 'sf', 'f']);
    expect(bracketRoundCodes(64)).toEqual(['ro64', 'ro32', 'ro16', 'qf', 'sf', 'f']);
  });

  it('falls back to Round of 16 up to the Final without a capacity', () => {
    expect(bracketRoundCodes(null)).toEqual(['ro16', 'qf', 'sf', 'f']);
    expect(bracketRoundCodes(undefined)).toEqual(['ro16', 'qf', 'sf', 'f']);
  });

  it('never goes past the biggest known round', () => {
    expect(bracketRoundCodes(512)).toHaveLength(6);
  });
});

describe('capacityFromEnabledCodes', () => {
  it('takes the largest selected bracket code', () => {
    expect(capacityFromEnabledCodes(['qualifiers', 'ro32', 'qf', 'f'])).toBe(32);
    expect(capacityFromEnabledCodes(['sf', 'f'])).toBe(4);
    expect(capacityFromEnabledCodes(['qualifiers', 'groups'])).toBeNull();
  });
});

describe('planDivisionRounds', () => {
  it('orders stages before the selected bracket codes', () => {
    const plan = planDivisionRounds({
      enabledCodes: ['qualifiers', 'groups', 'qf', 'sf', 'f'],
      bracketType: 'single',
    });
    expect(plan.map((round) => round.settings.code)).toEqual(['qualifiers', 'groups', 'qf', 'sf', 'f']);
    expect(plan[0]?.settings).toMatchObject({ type: 'qualifiers', format: 'qualifier', enabled: true });
  });

  it('adds one loser round per winner round after the first for double elimination', () => {
    const plan = planDivisionRounds({
      enabledCodes: ['qf', 'sf', 'f'],
      bracketType: 'double',
    });
    expect(plan.map((round) => round.name)).toEqual([
      'Quarterfinals', 'Semifinals', 'Finals', 'Losers round 1', 'Losers round 2',
    ]);
    expect(plan.slice(3).map((round) => round.settings)).toEqual([
      { code: 'lr1', type: 'bracket', side: 'losers', enabled: true, format: 'team_match' },
      { code: 'lr2', type: 'bracket', side: 'losers', enabled: true, format: 'team_match' },
    ]);
  });

  it('falls back to the default bracket when no codes are selected', () => {
    const plan = planDivisionRounds({ enabledCodes: [], bracketType: 'single' });
    expect(plan.map((round) => round.settings.code)).toEqual(['ro16', 'qf', 'sf', 'f']);
  });
});
