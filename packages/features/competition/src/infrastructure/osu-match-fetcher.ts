import type { OsuMatchFetcher } from '../domain/index.js';
import { DomainError } from '@osutourney/domain-kit';

export type OsuApiEnv = {
  OSU_CLIENT_ID?: string;
  OSU_CLIENT_SECRET?: string;
};

type TokenCache = {
  accessToken: string;
  expiresAtMs: number;
};

/**
 * osu! API v2 match fetcher using application client_credentials.
 * Returns undefined when credentials are missing (callers fall back to link-only).
 */
export function createOsuMatchFetcher(
  env: OsuApiEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): OsuMatchFetcher | undefined {
  const clientId = env.OSU_CLIENT_ID?.trim() ?? '';
  const clientSecret = env.OSU_CLIENT_SECRET?.trim() ?? '';
  if (!clientId || !clientSecret) return undefined;
  return new ClientCredentialsOsuMatchFetcher(clientId, clientSecret, fetchImpl);
}

export class ClientCredentialsOsuMatchFetcher implements OsuMatchFetcher {
  private cache: TokenCache | undefined;

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async getMatch(matchId: string): Promise<unknown> {
    const id = matchId.trim();
    if (!id) throw DomainError.invalid('osu match id is required');
    const token = await this.getAccessToken();
    const response = await this.fetchImpl(`https://osu.ppy.sh/api/v2/matches/${encodeURIComponent(id)}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw DomainError.upstream(`osu match fetch failed (${response.status}): ${body.slice(0, 300)}`);
    }
    return response.json();
  }

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.cache && this.cache.expiresAtMs > now + 30_000) {
      return this.cache.accessToken;
    }
    const response = await this.fetchImpl('https://osu.ppy.sh/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: 'client_credentials',
        scope: 'public',
      }),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw DomainError.upstream(`osu token request failed (${response.status}): ${body.slice(0, 300)}`);
    }
    const json = await response.json() as { access_token?: string; expires_in?: number };
    if (!json.access_token) throw new Error('osu token response missing access_token');
    const expiresInSec = typeof json.expires_in === 'number' ? json.expires_in : 3600;
    this.cache = {
      accessToken: json.access_token,
      expiresAtMs: now + expiresInSec * 1000,
    };
    return json.access_token;
  }
}
