import { describe, expect, it } from 'vitest';
import { matchesQuery, pageCount, paginateRows, wantsListPage } from './pagination.js';

describe('paginateRows', () => {
  it('returns the requested window and clamps a page past the end', () => {
    const rows = Array.from({ length: 25 }, (_, index) => index + 1);
    const first = paginateRows(rows, 1, 10);
    expect(first.items).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(first.meta).toMatchObject({ page: 1, limit: 10, total: 25, pages: 3 });

    const last = paginateRows(rows, 9, 10);
    expect(last.items).toEqual([21, 22, 23, 24, 25]);
    expect(last.meta.page).toBe(3);
  });

  it('keeps an empty list on page 1', () => {
    const empty = paginateRows([], 4, 20);
    expect(empty.items).toEqual([]);
    expect(empty.meta).toMatchObject({ page: 1, total: 0, pages: 1 });
    expect(pageCount(0, 20)).toBe(1);
  });
});

describe('list paging helpers', () => {
  it('detects an explicit page and matches text across row fields', () => {
    expect(wantsListPage({})).toBe(false);
    expect(wantsListPage({ page: '2' })).toBe(true);
    expect(matchesQuery({ name: 'Roster', username: 'peppy' }, 'pep', ['name', 'username'])).toBe(true);
    expect(matchesQuery({ name: 'Roster' }, 'admin', ['name'])).toBe(false);
  });
});
