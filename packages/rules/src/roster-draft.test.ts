import { describe, expect, it } from 'vitest';
import { rosterCap, snakeOrder } from './roster-draft.js';

describe('snakeOrder', () => {
  it('reverses the direction every round', () => {
    expect(snakeOrder([3, 3, 3], 9)).toEqual([0, 1, 2, 2, 1, 0, 0, 1, 2]);
  });

  it('skips full teams and stops when none has room', () => {
    expect(snakeOrder([1, 2, 0], 10)).toEqual([0, 1, 1]);
    expect(snakeOrder([2, 2], 3)).toEqual([0, 1, 1]);
    expect(snakeOrder([], 3)).toEqual([]);
  });
});

describe('rosterCap', () => {
  it('is never below the team size', () => {
    expect(rosterCap({ teamSize: 4, teamRoster: 8 })).toBe(8);
    expect(rosterCap({ teamSize: 3, teamRoster: 0 })).toBe(3);
  });
});
