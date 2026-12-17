import type { AuditWriter } from '@osutourney/audit';
import { parseUserId } from '@osutourney/contracts';
import type { UserRepository } from '../domain/index.js';
import { encryptTokenBag, redactUserForAudit } from './token-crypto.js';

type Fetch = typeof globalThis.fetch;

type OAuthTokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
};

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

async function checkedJson<T>(response: Response, provider: string): Promise<T> {
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`${provider} OAuth request failed (${response.status}): ${detail}`);
  }
  return response.json() as Promise<T>;
}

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

    async exchangeCode(code: string) {
      const tokenResponse = await fetcher('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: required('DISCORD_CLIENT_ID'),
          client_secret: required('DISCORD_CLIENT_SECRET'),
          grant_type: 'authorization_code',
          code,
          redirect_uri: required('DISCORD_REDIRECT_URI'),
        }),
      });
      const tokens = await checkedJson<OAuthTokenResponse>(tokenResponse, 'Discord');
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
      const user = await repo.upsertDiscord({
        discordId: profile.id,
        username,
        avatarUrl,
        profile: {
          discordIdentity: { username, avatarUrl },
          discordTokens: encryptTokenBag({
            accessToken: tokens.access_token,
            refreshToken: tokens.refresh_token,
            expiresAt: tokens.expires_in
              ? new Date(Date.now() + tokens.expires_in * 1_000).toISOString()
              : undefined,
            tokenType: tokens.token_type,
            scope: tokens.scope,
          }),
        },
      });
      await audit({
        actor_id: user.id,
        action: 'identity.discord.upsert',
        entityType: 'user',
        entityId: String(user.id),
        after: redactUserForAudit(user),
      });
      return { user, tokens };
    },
  };
}

export function osuOAuth(repo: UserRepository, audit: AuditWriter, fetcher: Fetch = fetch) {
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

    async exchangeCode(code: string, userId: string) {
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
      const storedTokens = encryptTokenBag({
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: tokens.expires_in
          ? new Date(Date.now() + tokens.expires_in * 1_000).toISOString()
          : undefined,
        tokenType: tokens.token_type,
        scope: tokens.scope,
      });
      const uid = parseUserId(userId);
      if (!uid) throw new Error('User not found');
      const countryRaw = profile.country_code ?? profile.country?.code ?? null;
      const countryCode = typeof countryRaw === 'string' && /^[a-zA-Z]{2}$/.test(countryRaw.trim())
        ? countryRaw.trim().toUpperCase()
        : null;
      const user = await repo.linkOsu(uid, String(profile.id), {
        username: profile.username,
        avatarUrl: profile.avatar_url,
        countryCode,
        tokens: storedTokens,
      });
      if (!user) throw new Error('User not found');
      await audit({
        actor_id: userId,
        action: 'identity.osu.link',
        entityType: 'user',
        entityId: userId,
        after: { osuId: String(profile.id) },
      });
      return { user, tokens };
    },
  };
}
