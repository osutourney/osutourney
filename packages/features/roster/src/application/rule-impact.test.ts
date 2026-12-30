import { describe, expect, it } from 'vitest';
import { ruleChangeImpact } from './rule-impact.js';

const rules = { teamSize: 2, teamRoster: 3, countries: [] };
const player = (team_id: number | null, rank: number, country = 'MX') => ({ team_id, rank, country });

describe('ruleChangeImpact', () => {
  const entrants = [player(1, 100), player(1, 5000, 'US'), player(1, 900), player(2, 50), player(2, 60)];

  it('counts only players who stop meeting the rules', () => {
    expect(ruleChangeImpact({ ...rules, minRank: 1000 }, { minRank: 500 }, entrants).players).toBe(1);
    expect(ruleChangeImpact(rules, { countries: ['MX'] }, entrants).players).toBe(1);
    expect(ruleChangeImpact(rules, {}, entrants)).toEqual({ entrants: 5, players: 0, teams: 0 });
  });

  it('counts teams that stop fitting the roster', () => {
    expect(ruleChangeImpact(rules, { teamRoster: 2 }, entrants).teams).toBe(1);
    expect(ruleChangeImpact(rules, { teamRosterMin: 3 }, entrants).teams).toBe(1);
  });
});
