import { describe, expect, it, vi } from 'vitest';
import type { AuditWriter } from '@osutourney/audit';
import type { User, UserRepository } from '../domain/index.js';
import { getMe } from './index.js';
import { discordOAuth, osuOAuth } from './oauth.js';
import { projectAuthMe } from './provider-identity.js';

const audit: AuditWriter = vi.fn(async () => undefined);

function baseUser(overrides: Partial<User> = {}): User {
  return {
    id: 1,
    discordId: 'discord-1',
    osuId: '36780673',
    username: 'Lehenna',
    avatarUrl: 'https://cdn.discordapp.com/avatars/discord-1/abc.png',
    profile: {},
    disabled: false,
    ...overrides,
  };
}

describe('projectAuthMe', () => {
  it('projects provider identities and falls back for missing osu identity', () => {
    const me = projectAuthMe(
      baseUser({
        profile: {
          discordTokens: { accessToken: 'secret' },
          osuTokens: { accessToken: 'secret' },
          discordIdentity: {
            username: 'Lehenna',
            avatarUrl: 'https://cdn.discordapp.com/avatars/discord-1/abc.png',
          },
        },
      }),
    );

    expect(me.profile).toEqual({
      discordIdentity: {
        username: 'Lehenna',
        avatarUrl: 'https://cdn.discordapp.com/avatars/discord-1/abc.png',
      },
    });
    expect(me.discordUsername).toBe('Lehenna');
    expect(me.discordAvatarUrl).toBe('https://cdn.discordapp.com/avatars/discord-1/abc.png');
    expect(me.osuUsername).toBeNull();
    expect(me.osuAvatarUrl).toBe('https://a.ppy.sh/36780673');
    expect(me.osuCountryCode).toBeNull();
  });

  it('uses stored osu identity when present', () => {
    const me = projectAuthMe(
      baseUser({
        username: 'Lehenna',
        countryCode: 'US',
        profile: {
          osuIdentity: {
            username: 'Cookiezi',
            avatarUrl: 'https://a.ppy.sh/124493',
            countryCode: 'KR',
          },
        },
      }),
    );

    expect(me.osuUsername).toBe('Cookiezi');
    expect(me.osuAvatarUrl).toBe('https://a.ppy.sh/124493');
    expect(me.osuCountryCode).toBe('KR');
    expect(me.discordUsername).toBe('Lehenna');
  });
});

describe('getMe', () => {
  it('returns projected provider fields from the repository user', async () => {
    const repo: UserRepository = {
      upsertDiscord: vi.fn(),
      findById: vi.fn(async () =>
        baseUser({
          profile: {
            discordTokens: { accessToken: 'x' },
            osuIdentity: { username: 'peppy', avatarUrl: 'https://a.ppy.sh/2' },
          },
        }),
      ),
      linkOsu: vi.fn(),
      updatePreferences: vi.fn(),
    };

    const me = await getMe(repo, '1');
    expect(me.osuUsername).toBe('peppy');
    expect(me.osuAvatarUrl).toBe('https://a.ppy.sh/2');
    expect((me.profile as Record<string, unknown>).discordTokens).toBeUndefined();
  });
});

describe('OAuth provider identity writes', () => {
  it('stores discordIdentity on Discord upsert', async () => {
    process.env.DISCORD_CLIENT_ID = 'client';
    process.env.DISCORD_CLIENT_SECRET = 'secret';
    process.env.DISCORD_REDIRECT_URI = 'http://localhost/callback';
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');

    const upsertDiscord = vi.fn(async (input) =>
      baseUser({
        discordId: input.discordId,
        username: input.username,
        avatarUrl: input.avatarUrl ?? null,
        profile: input.profile ?? {},
      }),
    );
    const repo: UserRepository = {
      upsertDiscord,
      findById: vi.fn(),
      linkOsu: vi.fn(),
      updatePreferences: vi.fn(),
    };

    const fetcher = vi.fn(async (url: string) => {
      if (String(url).includes('/oauth2/token')) {
        return new Response(
          JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          id: 'discord-1',
          username: 'lehenna',
          global_name: 'Lehenna',
          avatar: 'abc',
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    await discordOAuth(repo, audit, fetcher).exchangeCode('code');

    expect(upsertDiscord).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'Lehenna',
        avatarUrl: 'https://cdn.discordapp.com/avatars/discord-1/abc.png',
        profile: expect.objectContaining({
          discordIdentity: {
            username: 'Lehenna',
            avatarUrl: 'https://cdn.discordapp.com/avatars/discord-1/abc.png',
          },
          discordTokens: expect.any(Object),
        }),
      }),
    );
  });

  it('stores osuIdentity on osu link without wiping sibling profile keys', async () => {
    process.env.OSU_CLIENT_ID = 'client';
    process.env.OSU_CLIENT_SECRET = 'secret';
    process.env.OSU_REDIRECT_URI = 'http://localhost/callback';
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');

    const existingProfile = {
      discordIdentity: { username: 'Lehenna', avatarUrl: 'https://cdn.discordapp.com/x.png' },
      discordTokens: { accessToken: 'd' },
      osuIdentity: { username: 'old', avatarUrl: null },
    };

    const linkOsu = vi.fn(
      async (
        id: number,
        osuId: string,
        input?: {
          username?: string;
          avatarUrl?: string | null;
          countryCode?: string | null;
          tokens?: Record<string, unknown>;
        },
      ) => {
        const profile = {
          ...existingProfile,
          ...(input?.tokens ? { osuTokens: input.tokens } : {}),
          ...(input?.username
            ? {
                osuIdentity: {
                  username: input.username,
                  avatarUrl: input.avatarUrl ?? null,
                  ...(input.countryCode ? { countryCode: input.countryCode } : {}),
                },
              }
            : {}),
        };
        return baseUser({
          id,
          osuId,
          username: input?.username ?? 'Lehenna',
          avatarUrl: input?.avatarUrl ?? null,
          countryCode: input?.countryCode ?? null,
          profile,
        });
      },
    );
    const repo: UserRepository = {
      upsertDiscord: vi.fn(),
      findById: vi.fn(),
      linkOsu,
    };

    const fetcher = vi.fn(async (url: string) => {
      if (String(url).includes('/oauth/token')) {
        return new Response(
          JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          id: 36780673,
          username: 'peppy',
          avatar_url: 'https://a.ppy.sh/36780673',
          country_code: 'au',
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const { user } = await osuOAuth(repo, audit, fetcher).exchangeCode('code', '1');

    expect(linkOsu).toHaveBeenCalledWith(
      1,
      '36780673',
      expect.objectContaining({
        username: 'peppy',
        avatarUrl: 'https://a.ppy.sh/36780673',
        countryCode: 'AU',
        tokens: expect.any(Object),
      }),
    );
    expect((user.profile as Record<string, unknown>).discordIdentity).toEqual(
      existingProfile.discordIdentity,
    );
    expect((user.profile as Record<string, unknown>).osuIdentity).toEqual({
      username: 'peppy',
      avatarUrl: 'https://a.ppy.sh/36780673',
      countryCode: 'AU',
    });
  });

  it('keeps osuIdentity when Discord profile merge only adds discord fields', () => {
    const existing = {
      osuIdentity: { username: 'peppy', avatarUrl: 'https://a.ppy.sh/2' },
      osuTokens: { accessToken: 'o' },
    };
    const incoming = {
      discordIdentity: { username: 'Lehenna', avatarUrl: 'https://cdn.discordapp.com/x.png' },
      discordTokens: { accessToken: 'd' },
    };
    const merged = { ...existing, ...incoming };
    expect(merged.osuIdentity).toEqual(existing.osuIdentity);
    expect(merged.discordIdentity).toEqual(incoming.discordIdentity);
  });
});
