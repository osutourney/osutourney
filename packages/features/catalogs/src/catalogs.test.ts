import { describe, expect, it } from 'vitest';
import { catalogResources, filterCatalogRows, isCatalogResource } from './index.js';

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
