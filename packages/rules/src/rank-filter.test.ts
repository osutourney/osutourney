import { describe, expect, it } from 'vitest';
import { parseRankFilter, rankFilterMatches } from './rank-filter.js';

describe('rank filter', () => {
  it('reads a single rank and a span', () => {
    expect(parseRankFilter('500')).toEqual({ from: 500, to: 500 });
    expect(parseRankFilter('50000-1000')).toEqual({ from: 1000, to: 50000 });
    expect(parseRankFilter('abc')).toBeNull();
    expect(parseRankFilter('')).toBeNull();
  });

  it('keeps editions whose rank range overlaps the span', () => {
    expect(rankFilterMatches('1000-5000', 4000, 9000)).toBe(true);
    expect(rankFilterMatches('1000-5000', 6000, null)).toBe(false);
    expect(rankFilterMatches('1000-5000', null, 500)).toBe(false);
    expect(rankFilterMatches('200000-1000000', 2_000_000, null)).toBe(true);
    expect(rankFilterMatches('', 1, 2)).toBe(true);
  });
});
