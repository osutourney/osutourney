import { describe, expect, it } from 'vitest';
import {
  mapOpsDirectoryEdition, mapOpsDirectoryUser, mapOpsServerRow, mapOpsTournamentRow,
  matchesServerPlanFilter,
} from '../index.js';

describe('ops servers / directory helpers', () => {
  it('matches premium as pro', () => {
    expect(matchesServerPlanFilter('pro', 'premium')).toBe(true);
    expect(matchesServerPlanFilter('donor', 'premium')).toBe(true);
    expect(matchesServerPlanFilter('free', 'premium')).toBe(false);
    expect(matchesServerPlanFilter('free', 'free')).toBe(true);
    expect(matchesServerPlanFilter('pro', 'any')).toBe(true);
  });

  it('maps entitlement rows for the servers surface', () => {
    const expiresAt = new Date('2026-06-01T00:00:00.000Z');
    expect(mapOpsServerRow({
      id: 'e1',
      guild_id: 'g1',
      user_id: null,
      tournament_id: null,
      edition_id: null,
      key: 'guild_pro',
      plan: 'pro',
      status: 'active',
      source: 'paddle',
      paymentStatus: 'paid',
      billingInterval: 'month',
      limits: {},
      startsAt: null,
      expiresAt,
      graceUntil: null,
      cancelsOn: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    })).toEqual({
      guild_id: 'g1',
      plan: 'pro',
      status: 'active',
      payment_status: 'paid',
      ends_at: expiresAt.toISOString(),
    });
  });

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
