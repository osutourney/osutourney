import type { AuditWriter } from '@osutourney/audit';
import type { DiscordUserInput, OsuUserInput, UserRepository } from '../domain/index.js';
import { linkDiscordAccount, linkOsuAccount, signInWithOsu } from './link-accounts.js';
import { authConfig, requireSetting } from './auth-config.js';
import { encryptTokenBag } from './token-crypto.js';

type Fetch = typeof globalThis.fetch;

type OAuthTokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
};

const settingKeys = { CLIENT_ID: 'clientId', CLIENT_SECRET: 'clientSecret', REDIRECT_URI: 'redirectUri' } as const;

/** `name` is the environment variable the app reads it from, so errors point there. */
function required(name: `${'DISCORD' | 'OSU'}_${keyof typeof settingKeys}`): string {
  const [provider, ...rest] = name.split('_');
  const client = authConfig().oauth?.[provider === 'OSU' ? 'osu' : 'discord'];
  return requireSetting(client?.[settingKeys[rest.join('_') as keyof typeof settingKeys]], name);
}

async function checkedJson<T>(response: Response, provider: string): Promise<T> {
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`${provider} OAuth request failed (${response.status}): ${detail}`);
  }
  return response.json() as Promise<T>;
}

function storeTokens(tokens: OAuthTokenResponse) {
  return encryptTokenBag({
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: tokens.expires_in
      ? new Date(Date.now() + tokens.expires_in * 1_000).toISOString()
      : undefined,
    tokenType: tokens.token_type,
    scope: tokens.scope,
  });
}

async function requestDiscordTokens(grant: Record<string, string>, fetcher: Fetch) {
  const response = await fetcher('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: required('DISCORD_CLIENT_ID'),
      client_secret: required('DISCORD_CLIENT_SECRET'),
      ...grant,
    }),
  });
  return checkedJson<OAuthTokenResponse>(response, 'Discord');
}

export async function refreshDiscordTokens(refreshToken: string, fetcher: Fetch = fetch) {
  const tokens = await requestDiscordTokens({ grant_type: 'refresh_token', refresh_token: refreshToken }, fetcher);
  return { accessToken: tokens.access_token, stored: storeTokens(tokens) };
}

/** Discord is linked to an existing account; it never signs a user in by itself. */
export function discordOAuth(repo: UserRepository, audit: AuditWriter, fetcher: Fetch = fetch) {
  return {
    authUrl(state: string): string {
      const query = new URLSearchParams({
        client_id: required('DISCORD_CLIENT_ID'),
        redirect_uri: required('DISCORD_REDIRECT_URI'),
        response_type: 'code',
        scope: 'identify guilds',
        prompt: 'consent',
        state,
      });
      return `https://discord.com/api/oauth2/authorize?${query}`;
    },

    async linkAccount(code: string, userId: string) {
      const tokens = await requestDiscordTokens({
        grant_type: 'authorization_code',
        code,
        redirect_uri: required('DISCORD_REDIRECT_URI'),
      }, fetcher);
      const profileResponse = await fetcher('https://discord.com/api/users/@me', {
        headers: { authorization: `Bearer ${tokens.access_token}` },
      });
      const profile = await checkedJson<{
        id: string;
        username: string;
        global_name?: string | null;
        avatar?: string | null;
      }>(profileResponse, 'Discord');
      const username = profile.global_name || profile.username;
      const avatarUrl = profile.avatar
        ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png`
        : null;
      const input: DiscordUserInput = {
        discordId: profile.id,
        username,
        avatarUrl,
        profile: {
          discordIdentity: { username, avatarUrl },
          discordTokens: storeTokens(tokens),
        },
      };
      return linkDiscordAccount(repo, audit, userId, input);
    },
  };
}

export function osuOAuth(repo: UserRepository, audit: AuditWriter, fetcher: Fetch = fetch) {
  async function fetchIdentity(code: string): Promise<OsuUserInput> {
    const tokenResponse = await fetcher('https://osu.ppy.sh/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: required('OSU_CLIENT_ID'),
        client_secret: required('OSU_CLIENT_SECRET'),
        grant_type: 'authorization_code',
        code,
        redirect_uri: required('OSU_REDIRECT_URI'),
      }),
    });
    const tokens = await checkedJson<OAuthTokenResponse>(tokenResponse, 'osu!');
    const profileResponse = await fetcher('https://osu.ppy.sh/api/v2/me', {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    const profile = await checkedJson<{
      id: number;
      username: string;
      avatar_url?: string | null;
      country_code?: string | null;
      country?: { code?: string | null } | null;
    }>(profileResponse, 'osu!');
    const countryRaw = (profile.country_code ?? profile.country?.code ?? '').trim();
    return {
      osuId: String(profile.id),
      username: profile.username,
      avatarUrl: profile.avatar_url ?? null,
      countryCode: /^[a-zA-Z]{2}$/.test(countryRaw) ? countryRaw.toUpperCase() : null,
      tokens: storeTokens(tokens),
    };
  }

  return {
    authUrl(state: string): string {
      const query = new URLSearchParams({
        client_id: required('OSU_CLIENT_ID'),
        redirect_uri: required('OSU_REDIRECT_URI'),
        response_type: 'code',
        scope: 'identify',
        state,
      });
      return `https://osu.ppy.sh/oauth/authorize?${query}`;
    },

    /** Sign in: finds or creates the account that owns the osu! id. */
    async signIn(code: string) {
      return signInWithOsu(repo, audit, await fetchIdentity(code));
    },

    async linkAccount(code: string, userId: string) {
      return linkOsuAccount(repo, audit, userId, await fetchIdentity(code));
    },
  };
}
