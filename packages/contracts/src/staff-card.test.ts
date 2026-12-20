import { describe, expect, it } from 'vitest';
import { primaryStaffRole, rankStaffForCard } from './staff-card.js';

describe('rankStaffForCard', () => {
  const rows = [
    { username: 'ref', avatarUrl: null, roles: ['referee'] },
    { username: 'coach', avatarUrl: null, roles: ['co_host'] },
    { username: 'owner', avatarUrl: 'https://cdn/a.png', roles: ['referee', 'host'] },
    { username: 'artist', avatarUrl: null, roles: ['designer'] },
    { username: 'boss', avatarUrl: null, roles: ['admin'] },
  ];

  it('orders by most important role, then by name', () => {
    const { people, total } = rankStaffForCard(rows);
    expect(people.map((p) => `${p.name}:${p.role}`)).toEqual([
      'owner:host',
      'boss:co_host',
      'coach:co_host',
      'ref:referee',
      'artist:designer',
    ]);
    expect(total).toBe(5);
  });

  it('caps the list but keeps the real total for "+N"', () => {
    const { people, total } = rankStaffForCard(rows, 2);
    expect(people.map((p) => p.name)).toEqual(['owner', 'boss']);
    expect(total).toBe(5);
  });

  it('merges a user listed twice under their best role', () => {
    const { people } = rankStaffForCard([
      { username: 'a', avatarUrl: null, roles: ['referee'] },
      { username: 'a', avatarUrl: null, roles: ['host'] },
    ]);
    expect(people).toEqual([{ name: 'a', avatar: null, role: 'host' }]);
  });
});

describe('primaryStaffRole', () => {
  it('falls back to staff when no roles are set', () => {
    expect(primaryStaffRole([])).toBe('staff');
    expect(primaryStaffRole(['caster', 'streamer'])).toBe('streamer');
  });
});
