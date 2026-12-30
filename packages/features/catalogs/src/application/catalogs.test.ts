import { describe, expect, it } from 'vitest';
import { catalogResources, filterCatalogRows, isCatalogResource, isPublicCatalogResource, toCatalogItem } from '../index.js';

describe('catalog filters', () => {
  it('returns only requested ids in source order', () => {
    const rows = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
    expect(filterCatalogRows(rows, ['c', 'a'])).toEqual([rows[0], rows[2]]);
  });

  it('returns no rows for an empty id list', () => {
    expect(filterCatalogRows([{ id: 'a' }], [])).toEqual([]);
  });
});

describe('catalog resources', () => {
  it('includes players for join-backed username search', () => {
    expect(isCatalogResource('players')).toBe(true);
    expect(catalogResources).toContain('players');
  });
});

describe('catalog projection', () => {
  it('never exposes settings, profiles, permissions or discord ids', () => {
    const item = toCatalogItem({
      id: 1, name: 'x', settings: { irc: 'secret' }, profile: { a: 1 }, permissions: ['all'],
      discordId: '123', timezone: 'UTC', payload: {}, edition_id: 4,
    });
    expect(item).toEqual({ id: 1, name: 'x', edition_id: 4 });
  });

  it('treats only site entities as public', () => {
    expect(isPublicCatalogResource('teams')).toBe(true);
    expect(isPublicCatalogResource('lobbies')).toBe(false);
    expect(isPublicCatalogResource('staff-members')).toBe(false);
  });
});
