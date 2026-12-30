import { describe, expect, it } from 'vitest';
import { attachPooler, distinctPoolers, isActivePooler, type PoolerView } from './poolers.js';

const ana: PoolerView = { id: 1, name: 'Ana', avatarUrl: null, countryCode: 'MX' };
const bob: PoolerView = { id: 2, name: 'Bob', avatarUrl: null, countryCode: null };
const byId = new Map([[1, ana], [2, bob]]);

describe('poolers', () => {
  it('only active mappooler staff can be credited', () => {
    expect(isActivePooler({ active: true, roles: ['referee', 'mappooler'] })).toBe(true);
    expect(isActivePooler({ active: false, roles: ['mappooler'] })).toBe(false);
    expect(isActivePooler({ active: true, roles: ['mapper'] })).toBe(false);
    expect(isActivePooler(undefined)).toBe(false);
  });

  it('lists each credited pooler once, in pool order', () => {
    const maps = [
      { pooler_id: 2 }, { pooler_id: 1 }, { pooler_id: 2 }, { pooler_id: null }, { pooler_id: 99 },
    ];
    expect(distinctPoolers(maps, byId).map((pooler) => pooler.name)).toEqual(['Bob', 'Ana']);
    expect(distinctPoolers([], byId)).toEqual([]);
  });

  it('attaches the pooler to a beatmap, or null when uncredited', () => {
    expect(attachPooler({ id: 7, pooler_id: 1 }, byId).pooler).toBe(ana);
    expect(attachPooler({ id: 8, pooler_id: null }, byId).pooler).toBeNull();
    expect(attachPooler({ id: 9, pooler_id: 99 }, byId).pooler).toBeNull();
  });
});
