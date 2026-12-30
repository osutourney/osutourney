import { describe, expect, it } from 'vitest';
import {
  detectSeason,
  hemisphereFromTimezone,
  resolveSeasonSkin,
} from './seasonal-skin.js';

describe('detectSeason', () => {
  it('uses northern meteorological months', () => {
    expect(detectSeason(new Date(2026, 0, 15), 'north')).toBe('winter');
    expect(detectSeason(new Date(2026, 3, 10), 'north')).toBe('spring');
    expect(detectSeason(new Date(2026, 6, 1), 'north')).toBe('summer');
    expect(detectSeason(new Date(2026, 9, 15), 'north')).toBe('autumn');
  });

  it('puts Halloween and Christmas on their dates in both hemispheres', () => {
    expect(detectSeason(new Date(2026, 9, 31), 'north')).toBe('halloween');
    expect(detectSeason(new Date(2026, 11, 30), 'south')).toBe('christmas');
    expect(detectSeason(new Date(2027, 0, 6), 'north')).toBe('christmas');
    expect(detectSeason(new Date(2027, 0, 7), 'north')).toBe('winter');
  });

  it('inverts for the southern hemisphere', () => {
    expect(detectSeason(new Date(2026, 0, 15), 'south')).toBe('summer');
    expect(detectSeason(new Date(2026, 6, 1), 'south')).toBe('winter');
  });
});

describe('hemisphereFromTimezone', () => {
  it('defaults to north and detects common southern zones', () => {
    expect(hemisphereFromTimezone(null)).toBe('north');
    expect(hemisphereFromTimezone('America/Mexico_City')).toBe('north');
    expect(hemisphereFromTimezone('Australia/Sydney')).toBe('south');
    expect(hemisphereFromTimezone('America/Argentina/Buenos_Aires')).toBe('south');
  });
});

describe('resolveSeasonSkin', () => {
  it('honours off, forced seasons, and auto', () => {
    expect(resolveSeasonSkin('off')).toBeNull();
    expect(resolveSeasonSkin('winter')).toBe('winter');
    expect(
      resolveSeasonSkin('auto', { date: new Date(2026, 6, 1), hemisphere: 'north' }),
    ).toBe('summer');
    expect(
      resolveSeasonSkin('auto', { date: new Date(2026, 6, 1), timeZone: 'Australia/Sydney' }),
    ).toBe('winter');
  });
});
