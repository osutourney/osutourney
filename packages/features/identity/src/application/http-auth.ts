import { authConfig } from './auth-config.js';
import { accessTtl, refreshTtl } from './jwt.js';

export const ACCESS_TOKEN_COOKIE = 'auth_access_token';
export const REFRESH_TOKEN_COOKIE = 'auth_refresh_token';

type CookieOptions = {
  httpOnly?: boolean;
  sameSite?: 'lax';
  secure?: boolean;
  path?: string;
  maxAge?: number;
};

export type AuthCookieResponse = {
  cookie(name: string, value: string, options?: CookieOptions): unknown;
  clearCookie(name: string, options?: CookieOptions): unknown;
};

export type TokenRequest = {
  headers?: { authorization?: string; cookie?: string; [key: string]: unknown };
  cookies?: Record<string, unknown>;
};

const baseCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: authConfig().production,
  path: '/',
});

export function setAuthCookies(
  response: AuthCookieResponse,
  tokens: { accessToken: string; refreshToken: string },
): void {
  response.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...baseCookieOptions(),
    maxAge: ttlMilliseconds(accessTtl()),
  });
  response.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...baseCookieOptions(),
    maxAge: ttlMilliseconds(refreshTtl()),
  });
}

export function clearAuthCookies(response: AuthCookieResponse): void {
  response.clearCookie(ACCESS_TOKEN_COOKIE, baseCookieOptions());
  response.clearCookie(REFRESH_TOKEN_COOKIE, baseCookieOptions());
}

const OAUTH_NONCE_COOKIE = 'auth_oauth_nonce';

/** Ties an OAuth round trip to the browser that started it (login and account-linking CSRF). */
export function setOAuthNonceCookie(response: AuthCookieResponse, nonce: string): void {
  response.cookie(OAUTH_NONCE_COOKIE, nonce, { ...baseCookieOptions(), maxAge: 600_000 });
}

/** True when the callback runs in the browser that received `nonce`. */
export function matchesOAuthNonce(request: TokenRequest, nonce: unknown): boolean {
  return typeof nonce === 'string' && nonce !== ''
    && cookieValue(request.headers?.cookie, OAUTH_NONCE_COOKIE) === nonce;
}

export function clearOAuthNonceCookie(response: AuthCookieResponse): void {
  response.clearCookie(OAUTH_NONCE_COOKIE, baseCookieOptions());
}

export function extractTokenFromRequest(request: TokenRequest): string | undefined {
  const authorization = request.headers?.authorization;
  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) {
    const token = authorization.slice(7).trim();
    if (token) return token;
  }
  const parsedCookie = request.cookies?.[ACCESS_TOKEN_COOKIE];
  if (typeof parsedCookie === 'string' && parsedCookie) return parsedCookie;
  return cookieValue(request.headers?.cookie, ACCESS_TOKEN_COOKIE);
}

export function extractRefreshTokenFromRequest(request: TokenRequest): string | undefined {
  const parsedCookie = request.cookies?.[REFRESH_TOKEN_COOKIE];
  if (typeof parsedCookie === 'string' && parsedCookie) return parsedCookie;
  return cookieValue(request.headers?.cookie, REFRESH_TOKEN_COOKIE);
}

function cookieValue(header: unknown, name: string): string | undefined {
  if (typeof header !== 'string') return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

function ttlMilliseconds(value: string): number {
  const match = /^(\d+)(s|m|h|d)?$/.exec(value.trim());
  if (!match) throw new Error(`Unsupported JWT TTL: ${value}`);
  const amount = Number(match[1]);
  const multipliers: Record<string, number> = {
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  const multiplier = multipliers[match[2] ?? 's'] ?? 1_000;
  return amount * multiplier;
}
