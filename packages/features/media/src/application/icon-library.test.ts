import { describe, expect, it } from 'vitest';
import { nextIconLibrary } from '../index.js';

describe('team icon library', () => {
  it('puts the current icon first and removes duplicates', () => {
    expect(nextIconLibrary(['/uploads/old.webp', '/uploads/new.webp'], '/uploads/new.webp'))
      .toEqual(['/uploads/new.webp', '/uploads/old.webp']);
  });

  it('ignores non-string entries and caps the library', () => {
    const library = Array.from({ length: 60 }, (_, index) => `/uploads/${index}.webp`);
    const result = nextIconLibrary([...library, 42, null], '/uploads/current.webp');
    expect(result).toHaveLength(48);
    expect(result[0]).toBe('/uploads/current.webp');
    expect(result.every((item) => typeof item === 'string')).toBe(true);
  });
});