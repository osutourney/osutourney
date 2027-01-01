import { createHash } from 'node:crypto';
import type { ApiKeyAccessMode, ApiKeyRepository, ApiKeyRow } from '../domain/index.js';
import type { TokenRequest } from './http-auth.js';

export const API_KEY_PREFIX = 'ot_';

export type ApiKeyAuthContext = {
  kind: 'apiKey';
  keyId: number;
  userId: string;
  guildId: string;
  accessMode: ApiKeyAccessMode;
  /** `null` = all tournaments in the guild. */
  tournamentIds: number[] | null;
};

export function isApiKeyToken(token: string | undefined | null): boolean {
  return typeof token === 'string' && token.startsWith(API_KEY_PREFIX);
}

export function hashApiKey(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Prefer `X-Api-Key`, then Bearer `ot_…`. Session cookies are never API keys. */
export function extractApiKeyFromRequest(request: TokenRequest): string | undefined {
  const header = request.headers?.['x-api-key'] ?? request.headers?.['X-Api-Key'];
  if (typeof header === 'string' && header.trim()) {
    const value = header.trim();
    if (isApiKeyToken(value)) return value;
  }
  const authorization = request.headers?.authorization;
  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) {
    const token = authorization.slice(7).trim();
    if (isApiKeyToken(token)) return token;
  }
  return undefined;
}

export function apiKeyRowToAuth(row: ApiKeyRow): ApiKeyAuthContext | null {
  if (row.revoked || !row.guild_id || row.user_id == null) return null;
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return null;
  const mode = row.accessMode === 'write' ? 'write' : 'read';
  return {
    kind: 'apiKey',
    keyId: row.id,
    userId: String(row.user_id),
    guildId: row.guild_id,
    accessMode: mode,
    tournamentIds: Array.isArray(row.tournamentIds) ? row.tournamentIds.map(Number) : null,
  };
}

export async function resolveApiKeyAuth(
  repo: ApiKeyRepository,
  token: string,
): Promise<ApiKeyAuthContext | null> {
  if (!isApiKeyToken(token)) return null;
  const row = await repo.findByHash(hashApiKey(token));
  if (!row) return null;
  const auth = apiKeyRowToAuth(row);
  if (!auth) return null;
  void repo.touchLastUsed(row.id);
  return auth;
}

export function apiKeyAllowsTournament(
  auth: ApiKeyAuthContext,
  tournamentId: number | string,
): boolean {
  const id = Number(tournamentId);
  if (!Number.isInteger(id) || id <= 0) return false;
  if (auth.tournamentIds == null) return true;
  return auth.tournamentIds.includes(id);
}

export function apiKeyAllowsWrite(auth: ApiKeyAuthContext): boolean {
  return auth.accessMode === 'write';
}

/** Paths integration keys must never touch (even with write). */
export function isApiKeyDeniedPath(path: string): boolean {
  // The router matches paths without regard to case, so the deny-list must too.
  const p = (path.split('?')[0] || '/').toLowerCase();
  if (p === '/ops' || p.startsWith('/ops/')) return true;
  if (p.startsWith('/dashboard/ops')) return true;
  if (p.startsWith('/user/billing') || p.startsWith('/dashboard/billing')) return true;
  if (p.startsWith('/webhooks/')) return true;
  if (p.startsWith('/auth/')) return true;
  if (p.startsWith('/discord/') && !p.startsWith('/discord/interactions')) return true;
  if (p.startsWith('/staging-access')) return true;
  if (p === '/dashboard/notifications' || p.startsWith('/dashboard/notifications/')) return true;
  if (p.startsWith('/dashboard/media') || p.startsWith('/media/')) return true;
  if (p.startsWith('/dashboard/bancho') || p.startsWith('/bancho/')) return true;
  return false;
}

/** Site search POSTs count as read; everything else follows HTTP semantics. */
export function isApiKeyReadOperation(path: string, method: string): boolean {
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return true;
  const p = path.split('?')[0] || '/';
  if (m === 'POST' && (p.startsWith('/site/') || p === '/site')) return true;
  return false;
}

export function apiKeyRequiresWrite(path: string, method: string): boolean {
  return !isApiKeyReadOperation(path, method);
}
