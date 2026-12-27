import { describe, expect, it } from 'vitest';
import { actingUserId } from './acting-user.js';

describe('actingUserId', () => {
  it('returns the caller when no user is claimed or the claim matches', () => {
    expect(actingUserId({ userId: '7' })).toBe(7);
    expect(actingUserId({ userId: '7' }, '7')).toBe(7);
    expect(actingUserId({ userId: '7' }, 7)).toBe(7);
  });
  it('rejects a claim for another user', () => {
    expect(() => actingUserId({ userId: '7' }, '8')).toThrow('your own behalf');
  });
  it('requires authentication', () => {
    expect(() => actingUserId({})).toThrow('Authentication required');
  });
});
