import { describe, expect, it } from 'vitest';
import { appealsOpenForEdition, canFileAppeal } from './screening-appeal.js';

describe('appeal window', () => {
  it('is open until the edition becomes active', () => {
    expect(['draft', 'registration', 'screening', 'assignment'].every(appealsOpenForEdition)).toBe(true);
    expect(['active', 'completed', 'archived', undefined].some(appealsOpenForEdition)).toBe(false);
  });

  it('requires an appealable, undecided screening in an open edition', () => {
    expect(canFileAppeal({ appealable: true, appealStatus: null }, 'screening')).toBe(true);
    expect(canFileAppeal({ appealable: true, appealStatus: 'pending' }, 'screening')).toBe(true);
    expect(canFileAppeal({ appealable: false, appealStatus: null }, 'screening')).toBe(false);
    expect(canFileAppeal({ appealable: true, appealStatus: 'denied' }, 'screening')).toBe(false);
    expect(canFileAppeal({ appealable: true, appealStatus: null }, 'active')).toBe(false);
    expect(canFileAppeal({ appealable: true, appealStatus: null })).toBe(true);
  });
});