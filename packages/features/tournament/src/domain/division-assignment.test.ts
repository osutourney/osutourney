import { describe, expect, it } from 'vitest';
import {
  buildAutoAssignmentPlans,
  buildManualAssignmentPlans,
  detectBracketWinner,
  DivisionResolver,
  requireAssignmentReason,
  validateDivisionLifecycleTransition,
  type DivisionRecord,
} from './division-assignment.js';

const divisions: DivisionRecord[] = [
  {
    id: 1,
    edition_id: 10,
    name: 'Open',
    slug: 'open',
    eligibility_rules: { minRank: 1, maxRank: 5000 },
    capacity: 1,
    settings: { isDefault: true },
  },
  {
    id: 2,
    edition_id: 10,
    name: 'Intermediate',
    slug: 'intermediate',
    eligibility_rules: { minRank: 1001, maxRank: 20000 },
  },
];

describe('DivisionResolver', () => {
  it('recommends the best eligible division for a rank', () => {
    const resolver = new DivisionResolver(divisions);
    const result = resolver.recommend({
      type: 'player',
      id: 1,
      name: 'one',
      rank: 6000,
      screened: true,
      accepted: true,
    });
    expect(result.recommended_division_id).toBe(2);
    expect(result.fits.find((fit) => fit.division_id === 2)?.eligible).toBe(true);
  });

  it('uses the default division when a rank fits nowhere', () => {
    const resolver = new DivisionResolver(divisions);
    const result = resolver.recommend({
      type: 'player',
      id: 2,
      name: 'two',
      rank: 1,
      screened: true,
      accepted: true,
    });
    expect(result.recommended_division_id).toBe(1);
  });
});

describe('assignment guards', () => {
  it('requires an explicit reason for manual and force moves', () => {
    expect(() => requireAssignmentReason('manual', '  ')).toThrow(/reason/i);
    expect(() => requireAssignmentReason('force', undefined)).toThrow(/reason/i);
    expect(requireAssignmentReason('manual', 'Host override')).toBe('Host override');
  });

  it('rejects manual targets outside the edition', () => {
    expect(() => buildManualAssignmentPlans(
      [{ type: 'player', id: 1, division_id: 99, reason: 'override' }],
      divisions,
      'force',
    )).toThrow(/not found/i);
  });
});

describe('auto assignment', () => {
  it('falls back when a preferred division is full', () => {
    const resolver = new DivisionResolver(divisions);
    const recommendations = resolver.preview([
      { type: 'player', id: 1, name: 'one', rank: 1000, screened: true, accepted: true },
      { type: 'player', id: 2, name: 'two', rank: 1200, screened: true, accepted: true },
    ]);
    const plans = buildAutoAssignmentPlans(recommendations, divisions);
    expect(plans).toHaveLength(2);
    expect(plans.map((plan) => plan.division_id)).toEqual([1, 2]);
  });
});

describe('division lifecycle', () => {
  it('allows pending → running → completed only', () => {
    expect(() => validateDivisionLifecycleTransition('pending', 'running')).not.toThrow();
    expect(() => validateDivisionLifecycleTransition('running', 'completed')).not.toThrow();
    expect(() => validateDivisionLifecycleTransition('completed', 'running')).toThrow(/invalid/i);
  });
});

describe('bracket winner prefill', () => {
  it('reads the winner from the final node', () => {
    const winner = detectBracketWinner(
      1,
      [{ id: 5, division_id: 1 }],
      [{ id: 9, bracket_id: 5, next_node_id: null, loser_next_node_id: null, state: { winner_team_id: 77 } }],
      [],
    );
    expect(winner).toEqual({ winner_team_id: 77, bracket_id: 5, node_id: 9 });
  });

  it('never takes the winner of a group match as the champion', () => {
    const groupNode = { id: 3, bracket_id: 8, next_node_id: null, loser_next_node_id: null, state: { winner_team_id: 4 } };
    const group = { id: 8, name: 'Group A', type: 'group', division_id: 1 };
    expect(detectBracketWinner(1, [group], [groupNode], [])).toBeNull();
  });
});
