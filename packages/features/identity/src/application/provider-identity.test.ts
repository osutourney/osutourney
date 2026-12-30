import { configureSecrets } from '@osutourney/domain-kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditWriter } from '@osutourney/audit';
import type { DiscordUserInput, OsuUserInput, User, UserRepository } from '../domain/index.js';
import { getDiscordAccessToken } from './discord-access-token.js';
import { getMe } from './index.js';
import { configureAuth } from './auth-config.js';
import { discordOAuth, osuOAuth } from './oauth.js';
import { projectAuthMe } from './provider-identity.js';
import { encryptSecret } from './token-crypto.js';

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

function fakeRepo(overrides: Partial<UserRepository> = {}): UserRepository {
  return {
    upsertDiscord: vi.fn(),
    findById: vi.fn(async () => undefined),
    findByOsuId: vi.fn(async () => undefined),
    findByDiscordId: vi.fn(async () => undefined),
    upsertOsu: vi.fn(async (input: OsuUserInput) => baseUser({ discordId: null, ...input })),
    linkOsu: vi.fn(async (id: number, input: OsuUserInput) => baseUser({ id, osuId: input.osuId })),
    linkDiscord: vi.fn(async (id: number, input: DiscordUserInput) => baseUser({ id, discordId: input.discordId })),
    saveDiscordTokens: vi.fn(async () => undefined),
    hasActivity: vi.fn(async () => false),
    moveOsuIdentity: vi.fn(async (_from: number, to: number, input: DiscordUserInput) =>
      baseUser({ id: to, discordId: input.discordId })),
    updatePreferences: vi.fn(),
    ...overrides,
  };
}

/** Answers the token request first, then the profile request. */
function providerFetch(profile: unknown) {
  return vi.fn(async (url: string) => new Response(JSON.stringify(
    String(url).includes('/token') ? { access_token: 'a', refresh_token: 'r', expires_in: 3600 } : profile,
  ), { status: 200 })) as unknown as typeof fetch;
}

const osuFetch = () => providerFetch({
  id: 36780673, username: 'peppy', avatar_url: 'https://a.ppy.sh/36780673', country_code: 'au',
});
const discordFetch = () => providerFetch({
  id: 'discord-1', username: 'lehenna', global_name: 'Lehenna', avatar: 'abc',
});

beforeEach(() => {
  const client = { clientId: 'client', clientSecret: 'secret', redirectUri: 'http://localhost/callback' };
  configureAuth({
    jwtSecret: 'test-secret', accessTtl: '15m', refreshTtl: '30d', production: false,
    oauth: { discord: client, osu: client },
  });
  configureSecrets({ key: Buffer.alloc(32, 1).toString('base64'), production: false });
});

describe('projectAuthMe', () => {
  it('never reports the osu! name as a Discord name when Discord is not linked', () => {
    const me = projectAuthMe(baseUser({ discordId: null, username: 'peppy' }));
    expect(me.discordUsername).toBeNull();
    expect(me.discordAvatarUrl).toBeNull();
  });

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
    const repo = fakeRepo({
      findById: vi.fn(async () => baseUser({
        profile: {
          discordTokens: { accessToken: 'x' },
          osuIdentity: { username: 'peppy', avatarUrl: 'https://a.ppy.sh/2' },
        },
      })),
    });
    const me = await getMe(repo, '1');
    expect(me.osuUsername).toBe('peppy');
    expect(me.osuAvatarUrl).toBe('https://a.ppy.sh/2');
    expect((me.profile as Record<string, unknown>).discordTokens).toBeUndefined();
  });
});

describe('osu! sign-in', () => {
  it('upserts the account by osu! id with encrypted tokens', async () => {
    const repo = fakeRepo();
    await osuOAuth(repo, audit, osuFetch()).signIn('code');
    expect(repo.upsertOsu).toHaveBeenCalledWith({
      osuId: '36780673',
      username: 'peppy',
      avatarUrl: 'https://a.ppy.sh/36780673',
      countryCode: 'AU',
      tokens: expect.objectContaining({ accessToken: expect.stringMatching(/^enc:/) }),
    });
  });
});

describe('osu! linking for older Discord accounts', () => {
  it('links when the osu! id is free', async () => {
    const repo = fakeRepo({ findById: vi.fn(async () => baseUser({ osuId: null })) });
    await osuOAuth(repo, audit, osuFetch()).linkAccount('code', '1');
    expect(repo.linkOsu).toHaveBeenCalledWith(1, expect.objectContaining({ osuId: '36780673' }));
  });

  it('refuses an osu! id owned by someone else, or replacing the current one', async () => {
    const taken = fakeRepo({
      findById: vi.fn(async () => baseUser({ osuId: null })),
      findByOsuId: vi.fn(async () => baseUser({ id: 2 })),
    });
    await expect(osuOAuth(taken, audit, osuFetch()).linkAccount('code', '1')).rejects.toMatchObject({ code: 'OSU_IN_USE' });

    const other = fakeRepo({ findById: vi.fn(async () => baseUser({ osuId: '99' })) });
    await expect(osuOAuth(other, audit, osuFetch()).linkAccount('code', '1')).rejects.toMatchObject({ code: 'OSU_IN_USE' });
    expect(other.linkOsu).not.toHaveBeenCalled();
  });
});

describe('Discord linking', () => {
  const osuOnly = baseUser({ id: 5, discordId: null });
  const oldAccount = baseUser({ id: 2, osuId: null });

  it('stores the Discord identity on the signed-in account', async () => {
    const repo = fakeRepo({ findById: vi.fn(async () => osuOnly) });
    await discordOAuth(repo, audit, discordFetch()).linkAccount('code', '5');
    expect(repo.linkDiscord).toHaveBeenCalledWith(5, expect.objectContaining({
      discordId: 'discord-1',
      profile: {
        discordIdentity: {
          username: 'Lehenna',
          avatarUrl: 'https://cdn.discordapp.com/avatars/discord-1/abc.png',
        },
        discordTokens: expect.any(Object),
      },
    }));
  });

  it('recovers the older Discord-only account instead of duplicating it', async () => {
    const repo = fakeRepo({
      findById: vi.fn(async () => osuOnly), findByDiscordId: vi.fn(async () => oldAccount),
    });
    const user = await discordOAuth(repo, audit, discordFetch()).linkAccount('code', '5');
    expect(user.id).toBe(2);
    expect(repo.moveOsuIdentity).toHaveBeenCalledWith(5, 2, expect.objectContaining({ discordId: 'discord-1' }));
    expect(repo.linkDiscord).not.toHaveBeenCalled();
  });

  it.each([
    ['the owner already has osu!', osuOnly, baseUser({ id: 2, osuId: '7' }), false],
    ['the owner is disabled', osuOnly, baseUser({ id: 2, osuId: null, disabled: true }), false],
    ['the current account has its own Discord', baseUser({ id: 5, discordId: 'd-5' }), oldAccount, false],
    ['the current account would lose activity', osuOnly, oldAccount, true],
  ])('refuses when %s', async (_label, current, owner, active) => {
    const repo = fakeRepo({
      findById: vi.fn(async () => current),
      findByDiscordId: vi.fn(async () => owner),
      hasActivity: vi.fn(async () => active),
    });
    await expect(discordOAuth(repo, audit, discordFetch()).linkAccount('code', '5'))
      .rejects.toMatchObject({ code: 'DISCORD_IN_USE' });
    expect(repo.moveOsuIdentity).not.toHaveBeenCalled();
    expect(repo.linkDiscord).not.toHaveBeenCalled();
  });
});

describe('getDiscordAccessToken', () => {
  const withTokens = (access: string, refresh: string, expiresInMs: number) => baseUser({
    profile: {
      discordTokens: {
        accessToken: encryptSecret(access),
        refreshToken: encryptSecret(refresh),
        expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
      },
    },
  });

  it('returns null without Discord and reuses a valid token', async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    expect(await getDiscordAccessToken(fakeRepo({ findById: vi.fn(async () => baseUser()) }), 1, fetcher)).toBeNull();
    const user = withTokens('valid', 'r', 3_600_000);
    expect(await getDiscordAccessToken(fakeRepo({ findById: vi.fn(async () => user) }), 1, fetcher)).toBe('valid');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('refreshes an expired token once for concurrent callers', async () => {
    const user = withTokens('old', 'r', -1);
    const repo = fakeRepo({ findById: vi.fn(async () => user) });
    const fetcher = discordFetch();
    const tokens = await Promise.all([getDiscordAccessToken(repo, 1, fetcher), getDiscordAccessToken(repo, 1, fetcher)]);
    expect(tokens).toEqual(['a', 'a']);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(repo.saveDiscordTokens).toHaveBeenCalledTimes(1);
  });

  it('uses the token another replica stored when the refresh is rejected', async () => {
    const findById = vi.fn(async () => withTokens('fresh', 'r2', 3_600_000));
    const stale = withTokens('old', 'r1', -1);
    findById.mockResolvedValueOnce(stale);
    const rejected = vi.fn(async () => new Response('invalid_grant', { status: 400 })) as unknown as typeof fetch;
    expect(await getDiscordAccessToken(fakeRepo({ findById }), 1, rejected)).toBe('fresh');
  });
});
