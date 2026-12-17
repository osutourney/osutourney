import { describe, expect, it } from 'vitest';
import {
  canViewRoundStatsOnSite,
  isRoundStatsPublic,
  normalizeRoundStatsVisibility,
  roundMatchSettingsSchema,
} from './competition.js';

describe('round stats visibility', () => {
  it('normalizes legacy hidden/staff to private', () => {
    expect(normalizeRoundStatsVisibility('hidden')).toBe('private');
    expect(normalizeRoundStatsVisibility('staff')).toBe('private');
    expect(normalizeRoundStatsVisibility('public')).toBe('public');
    expect(normalizeRoundStatsVisibility(undefined)).toBe('private');
  });

  it('gates site preview to manageAll for private rounds', () => {
    expect(isRoundStatsPublic('public')).toBe(true);
    expect(canViewRoundStatsOnSite('private', false)).toBe(false);
    expect(canViewRoundStatsOnSite('private', true)).toBe(true);
    expect(canViewRoundStatsOnSite('hidden', true)).toBe(true);
  });

  it('parses statsVisibility through roundMatchSettingsSchema', () => {
    expect(roundMatchSettingsSchema.parse({ statsVisibility: 'staff' }).statsVisibility).toBe('private');
    expect(roundMatchSettingsSchema.parse({ statsVisibility: 'public' }).statsVisibility).toBe('public');
  });
});
