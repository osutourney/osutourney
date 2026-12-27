import { describe, expect, it } from 'vitest';
import { deriveRoundStatus } from './round-status.js';

const now = new Date('2026-06-10T12:00:00Z');
const past = new Date('2026-06-01T00:00:00Z');
const future = new Date('2026-06-20T00:00:00Z');

describe('deriveRoundStatus', () => {
  it('waits while the edition is not active', () => {
    expect(deriveRoundStatus({}, 'registration', now)).toBe('pending');
    expect(deriveRoundStatus({ startsAt: future }, 'assignment', now)).toBe('scheduled');
  });

  it('starts every round with the edition when there is no schedule', () => {
    expect(deriveRoundStatus({}, 'active', now)).toBe('ongoing');
  });

  it('follows the dates once the edition is active', () => {
    expect(deriveRoundStatus({ startsAt: future }, 'active', now)).toBe('scheduled');
    expect(deriveRoundStatus({ startsAt: past, endsAt: future }, 'active', now)).toBe('ongoing');
    expect(deriveRoundStatus({ startsAt: past, endsAt: past }, 'active', now)).toBe('finished');
  });

  it('postponing a started round moves it back to scheduled', () => {
    expect(deriveRoundStatus({ startsAt: future, settings: { status: 'ongoing' } }, 'active', now)).toBe('scheduled');
  });

  it('keeps finished rounds finished and disabled rounds pending', () => {
    expect(deriveRoundStatus({ settings: { status: 'completed' } }, 'active', now)).toBe('finished');
    expect(deriveRoundStatus({ settings: { enabled: false } }, 'active', now)).toBe('pending');
  });

  it('finishes everything once the edition is over', () => {
    expect(deriveRoundStatus({}, 'completed', now)).toBe('finished');
  });
});
