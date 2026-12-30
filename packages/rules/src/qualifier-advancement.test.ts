import { describe, expect, it } from 'vitest';
import { computeQualifierTopN, groupBypassTeamCount } from './qualifier-advancement.js';

describe('groupBypassTeamCount', () => {
  it('is zero when bypass is off', () => {
    expect(groupBypassTeamCount({ enabled: false, seedFrom: 1, seedTo: 8 })).toBe(0);
    expect(groupBypassTeamCount(undefined)).toBe(0);
  });

  it('counts the seeds in range', () => {
    expect(groupBypassTeamCount({ enabled: true, seedFrom: 1, seedTo: 8 })).toBe(8);
    expect(groupBypassTeamCount({ enabled: true, seedFrom: 5, seedTo: 8 })).toBe(4);
  });
});

describe('computeQualifierTopN', () => {
  it('quals + round of 32 + bypass top 8 needs 40 qualified', () => {
    const result = computeQualifierTopN({
      enabledCodes: ['qualifiers', 'ro32', 'qf', 'sf', 'f'],
      groupBypass: { enabled: true, seedFrom: 1, seedTo: 8 },
    });
    expect(result).toEqual({
      topN: 40,
      nextStage: 'bracket',
      nextStageTeams: 32,
      bypassTeams: 8,
      bracketCapacity: 32,
    });
  });

  it('groups of 80 + bypass top 8 needs 88 qualified', () => {
    const result = computeQualifierTopN({
      enabledCodes: ['qualifiers', 'groups', 'ro16', 'qf', 'sf', 'f'],
      groupTeams: 80,
      groupBypass: { enabled: true, seedFrom: 1, seedTo: 8 },
    });
    expect(result?.topN).toBe(88);
    expect(result?.nextStage).toBe('groups');
  });

  it('without bypass the bracket capacity alone is the top N', () => {
    expect(computeQualifierTopN({ enabledCodes: ['qualifiers', 'ro16', 'qf'] })?.topN).toBe(16);
  });

  it('needs the groups team count when groups are enabled', () => {
    expect(computeQualifierTopN({ enabledCodes: ['qualifiers', 'groups', 'ro16'] })).toBeNull();
  });

  it('returns null when there is no bracket and no capacity', () => {
    expect(computeQualifierTopN({ enabledCodes: ['qualifiers'] })).toBeNull();
  });

  it('uses the division capacity when no bracket code is enabled', () => {
    expect(computeQualifierTopN({ enabledCodes: ['qualifiers'], capacity: 8 })?.topN).toBe(8);
  });

  it('falls back to the default bracket when no codes are stored', () => {
    expect(computeQualifierTopN({ enabledCodes: [] })?.topN).toBe(16);
  });
});
