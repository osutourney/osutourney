import { describe, expect, it } from 'vitest';
import {
  mapOpsDirectoryEdition, mapOpsDirectoryUser, mapOpsTournamentRow,
} from '../index.js';

describe('ops directory helpers', () => {
  it('maps tournament directory rows', () => {
    expect(mapOpsTournamentRow({
      id: 't1',
      main_guild_id: 'guild-9',
      name: 'Osu Tourney',
      shortName: 'OT',
      description: null,
      logoUrl: null,
      rules: {},
      settings: {},
      verifiedAt: new Date(),
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })).toEqual({
      id: 't1',
      name: 'Osu Tourney',
      short_name: 'OT',
      main_guild_id: 'guild-9',
      is_verified: true,
    });
  });

  it('maps edition and user directory rows', () => {
    expect(mapOpsDirectoryEdition({
      id: 'ed1',
      tournament_id: 't1',
      name: '2026',
      index: 1,
      status: 'active',
      visibility: 'public',
      settings: {},
      startsAt: null,
      endsAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never)).toEqual({
      id: 'ed1',
      name: '2026',
      status: 'active',
      tournament_id: 't1',
      index: 1,
    });

    expect(mapOpsDirectoryUser({
      id: 'u1',
      username: 'alice',
      discordId: 'd1',
      osuId: 'o1',
      avatarUrl: 'https://cdn.example/a.png',
      countryCode: 'MX',
      timezone: 'America/Mexico_City',
      profile: { osuName: 'AliceOsu' },
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never)).toEqual({
      id: 'u1',
      discord_id: 'd1',
      discord_name: 'alice',
      discord_avatar: 'https://cdn.example/a.png',
      osu_id: 'o1',
      osu_name: 'AliceOsu',
      osu_avatar: 'https://cdn.example/a.png',
    });
  });
});
