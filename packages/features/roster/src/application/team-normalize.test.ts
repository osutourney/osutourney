import { describe, expect, it } from 'vitest';
import { buildPlayerUpdatePatch, normalizeTeamInput } from './roster-service.js';

describe('normalizeTeamInput', () => {
  it('maps Nest/Go icon alias onto logoUrl', () => {
    expect(normalizeTeamInput({
      edition_id: 1001,
      name: 'Alpha',
      icon: 'https://cdn.example/icon.png',
    })).toMatchObject({
      name: 'Alpha',
      logoUrl: 'https://cdn.example/icon.png',
    });
  });

  it('prefers explicit logoUrl over icon', () => {
    expect(normalizeTeamInput({
      name: 'Beta',
      logoUrl: 'https://cdn.example/logo.png',
      icon: 'https://cdn.example/icon.png',
      source: 'manual',
      countries: ['MX'],
      averageRank: 1000,
      editorPlayerIds: [2002],
    })).toMatchObject({
      logoUrl: 'https://cdn.example/logo.png',
      source: 'manual',
      countries: ['MX'],
      averageRank: 1000,
    });
  });
});

describe('buildPlayerUpdatePatch', () => {
  it('maps Nest/Go player write fields and merges profile', () => {
    expect(buildPlayerUpdatePatch({
      status: 'accepted',
      rank: 42,
      badge: 'gold',
      country: 'MX',
      timezone: 'America/Mexico_City',
      isReserve: true,
      team_id: 1001,
      profile: { bio: 'hi' },
    }, { osuName: 'Alice' })).toEqual({
      status: 'accepted',
      rank: 42,
      badge: 'gold',
      country: 'MX',
      timezone: 'America/Mexico_City',
      isReserve: true,
      team_id: 1001,
      profile: { osuName: 'Alice', bio: 'hi' },
    });
  });
});
