import { describe, expect, it } from 'vitest';
import { requirePlatformRole } from '../index.js';

describe('platform role gate', () => {
  it('allows active members with an accepted role', () => {
    expect(requirePlatformRole({ role: 'owner', active: true }, ['owner', 'operations'])).toBe(true);
  });

  it('rejects missing, inactive, and mismatched members', () => {
    expect(() => requirePlatformRole(undefined, 'owner')).toThrow();
    expect(() => requirePlatformRole({ role: 'owner', active: false }, 'owner')).toThrow();
    expect(() => requirePlatformRole({ role: 'support', active: true }, 'owner')).toThrow();
  });
});
