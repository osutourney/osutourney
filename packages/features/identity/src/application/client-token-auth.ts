import { createHash } from 'node:crypto';
import type { ClientTokenRepository, ClientTokenRow } from '../domain/index.js';
import type { TokenRequest } from './http-auth.js';

export const CLIENT_TOKEN_PREFIX = 'otc_';
export const CLIENT_TOKEN_HEADER = 'x-client-token';

export type ClientTokenAuthContext = {
  kind: 'client';
  tokenId: number;
  /** `null` = every public tournament. */
  tournamentIds: number[] | null;
  /** `null` = default CORS policy. */
  allowedOrigins: string[] | null;
};

export function isClientToken(token: string | undefined | null): token is string {
  return typeof token === 'string' && token.startsWith(CLIENT_TOKEN_PREFIX);
}

export function hashClientToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** `X-Client-Token`, then Bearer `otc_…`. Cookies never carry client tokens. */
export function extractClientTokenFromRequest(request: TokenRequest): string | undefined {
  const header = request.headers?.[CLIENT_TOKEN_HEADER] ?? request.headers?.['X-Client-Token'];
  if (typeof header === 'string' && isClientToken(header.trim())) return header.trim();
  const authorization = request.headers?.authorization;
  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) {
    const token = authorization.slice(7).trim();
    if (isClientToken(token)) return token;
  }
  return undefined;
}

export function clientTokenRowToAuth(row: ClientTokenRow, now = Date.now()): ClientTokenAuthContext | null {
  if (row.revoked) return null;
  if (row.expiresAt && row.expiresAt.getTime() <= now) return null;
  return {
    kind: 'client',
    tokenId: row.id,
    tournamentIds: row.tournamentIds,
    allowedOrigins: row.allowedOrigins,
  };
}

export async function resolveClientTokenAuth(
  repo: ClientTokenRepository,
  token: string,
): Promise<ClientTokenAuthContext | null> {
  if (!isClientToken(token)) return null;
  const row = await repo.findByHash(hashClientToken(token));
  if (!row) return null;
  const auth = clientTokenRowToAuth(row);
  if (!auth) return null;
  void repo.touchLastUsed(row.id);
  return auth;
}

/**
 * Allow-list: client tokens only read public data. `GET`/`HEAD` on `/site/*` and `/bbx/*`,
 * plus the `POST` search endpoints of `/site/*`. Everything else is refused.
 */
export function isClientTokenAllowed(path: string, method: string): boolean {
  const p = path.split('?')[0] || '/';
  const m = method.toUpperCase();
  const site = p === '/site' || p.startsWith('/site/');
  const bbx = p === '/bbx' || p.startsWith('/bbx/');
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return site || bbx;
  return m === 'POST' && site;
}

export function clientTokenAllowsTournament(
  auth: ClientTokenAuthContext,
  tournamentId: number | string,
): boolean {
  const id = Number(tournamentId);
  if (!Number.isInteger(id) || id <= 0) return false;
  if (auth.tournamentIds == null) return true;
  return auth.tournamentIds.includes(id);
}

/** `null` allowed origins = defer to the platform CORS policy. */
export function clientTokenAllowsOrigin(auth: ClientTokenAuthContext, origin: string | undefined): boolean {
  if (auth.allowedOrigins == null || !origin) return true;
  return auth.allowedOrigins.includes(origin);
}
