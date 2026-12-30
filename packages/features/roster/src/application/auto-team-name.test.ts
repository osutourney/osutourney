import { describe, expect, it } from 'vitest';
import { nextAutoTeamName } from './roster-service.js';

describe('nextAutoTeamName', () => {
  it('starts at Auto A01 when none exist', () => {
    expect(nextAutoTeamName([])).toBe('Auto A01');
  });

  it('continues past the highest existing Auto A##', () => {
    expect(nextAutoTeamName(['Seeded Wolves', 'Auto A03', 'Auto A12', 'Auto A09'])).toBe('Auto A13');
  });

  it('offsets by teams already created in the same run', () => {
    expect(nextAutoTeamName(['Auto A12'], 0)).toBe('Auto A13');
    expect(nextAutoTeamName(['Auto A12'], 1)).toBe('Auto A14');
  });
});
