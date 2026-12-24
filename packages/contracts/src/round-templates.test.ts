import { describe, expect, it } from 'vitest';
import {
  bracketRoundCodes,
  capacityFromEnabledCodes,
  inheritStageSettings,
  losersBracketLayout,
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

describe('losersBracketLayout', () => {
  it('leaves as many survivors as the next winners round drops', () => {
    expect(losersBracketLayout(4).map((round) => round.matches)).toEqual([4, 4, 2, 2, 1, 1]);
    expect(losersBracketLayout(1)).toEqual([]);
  });

  it('reduces direct losers entrants before the first drop', () => {
    expect(losersBracketLayout(4, 16).map((round) => round.matches)).toEqual([8, 8, 4, 4, 2, 2, 1, 1]);
    expect(losersBracketLayout(1, 4).map((round) => [round.kind, round.matches]))
      .toEqual([['entry', 2], ['entry', 1], ['drop', 1]]);
  });
});

describe('inheritStageSettings', () => {
  const losers = { code: 'lr2', stageCode: 'sf', side: 'losers', type: 'bracket', enabled: true, mappool_id: 1 };
  const stage = { code: 'sf', type: 'bracket', enabled: false, status: 'ongoing', mappool_id: 9, draft: { bestOf: 11 } };

  it('takes mappool and rules from the stage but keeps its own identity', () => {
    expect(inheritStageSettings(losers, stage)).toEqual({
      code: 'lr2', stageCode: 'sf', side: 'losers', type: 'bracket', enabled: true, mappool_id: 9, draft: { bestOf: 11 },
    });
  });

  it('respects rounds staff customized', () => {
    expect(inheritStageSettings({ ...losers, stageOverride: true }, stage)).toBeNull();
    expect(inheritStageSettings({ code: 'lr2' }, stage)).toBeNull();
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

  it('adds two losers rounds per winner round after the first, tied to a winners stage', () => {
    const plan = planDivisionRounds({
      enabledCodes: ['ro16', 'qf', 'sf', 'f', 'gf'],
      bracketType: 'double',
    });
    expect(plan.slice(5).map((round) => [round.settings.code, round.settings.stageCode, round.name])).toEqual([
      ['lr1', 'qf', 'Quarterfinals · Losers'],
      ['lr2', 'sf', 'Semifinals · Losers 1'],
      ['lr3', 'sf', 'Semifinals · Losers 2'],
      ['lr4', 'f', 'Finals · Losers 1'],
      ['lr5', 'f', 'Finals · Losers 2'],
      ['lr6', 'gf', 'Grand finals · Losers'],
    ]);
    expect(plan[5]?.settings).toEqual({
      code: 'lr1', stageCode: 'qf', type: 'bracket', side: 'losers', enabled: true, format: 'team_match',
    });
  });

  it('ends the losers bracket on the final when there is no grand final round', () => {
    const plan = planDivisionRounds({ enabledCodes: ['qf', 'sf', 'f'], bracketType: 'double' });
    expect(plan.slice(3).map((round) => round.settings.stageCode)).toEqual(['sf', 'f', 'f', 'f']);
  });

  it('falls back to the default bracket when no codes are selected', () => {
    const plan = planDivisionRounds({ enabledCodes: [], bracketType: 'single' });
    expect(plan.map((round) => round.settings.code)).toEqual(['ro16', 'qf', 'sf', 'f']);
  });
});
