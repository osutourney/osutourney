import type { StaffAccess } from '@osutourney/contracts/staff-access';
import { describe, expect, it } from 'vitest';
import { poolView, visibleMaps } from './pool-visibility.js';

const access = (...capabilities: StaffAccess['capabilities']): StaffAccess => ({
  roles: [], capabilities, isGuildAdmin: false, scope: { scopeType: null, regionCodes: [], divisionId: null },
});

describe('poolView', () => {
  it('shows a published pool to any staff', () => {
    expect(poolView(access('readDashboard'), true)).toBe('all');
  });

  it('keeps a hidden pool from staff with no job on it', () => {
    expect(poolView(access('readDashboard', 'joinLobbyAsStreamer'), false)).toBe('none');
  });

  it('keeps it open to who builds, tests or referees', () => {
    for (const capability of ['modifyMappools', 'uploadReplays', 'joinLobbyAsReferee'] as const) {
      expect(poolView(access(capability), false)).toBe('all');
    }
  });

  it('narrows a mapper to their own maps', () => {
    expect(poolView(access('viewHiddenMappools', 'modifyOwnMappedBeatmaps'), false)).toBe('own');
  });
});

describe('visibleMaps', () => {
  const maps = [{ mapper: 'Lumen' }, { mapper: 'mizu & lumen' }, { mapper: 'nebli' }];

  it('finds the mapper in collaborations, whatever the case', () => {
    expect(visibleMaps(maps, 'own', 'LUMEN')).toEqual(maps.slice(0, 2));
  });

  it('shows nothing without an osu! name or a job', () => {
    expect(visibleMaps(maps, 'own', null)).toEqual([]);
    expect(visibleMaps(maps, 'none', 'Lumen')).toEqual([]);
  });
});
