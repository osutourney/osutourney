import { createHash } from 'node:crypto';

/**
 * Fixed-window rate limit shared by every API replica through Redis.
 * Key: `ot:rl:<tier>:<identity>:<window>`; one Lua call does INCR + PEXPIRE atomically.
 * Redis down → fail open (the request passes) and `security.rate_limit.redis_down` is logged.
 */

export type RateTier = 'auth' | 'anon' | 'apikey' | 'client' | 'jwt';

export const RATE_LIMITS: Record<RateTier, number> = {
  auth: 30,
  anon: 60,
  apikey: 60,
  client: 180,
  jwt: 300,
};

export const RATE_WINDOW_MS = 60_000;

type Headers = Record<string, string | string[] | undefined>;

export type RateLimitRequest = {
  path?: string
  ip?: string
  headers?: Headers
  cookies?: Record<string, unknown>
  socket?: { remoteAddress?: string }
};

export type RateLimitResponse = {
  setHeader: (name: string, value: string) => void
  status: (code: number) => { json: (body: unknown) => void }
};

/** The subset of ioredis this needs, so tests can pass a fake. */
export type RateLimitStore = {
  eval: (script: string, keys: number, ...args: Array<string | number>) => Promise<unknown>
};

export type RateLimitLogger = {
  warn: (message: string, fields?: Record<string, unknown>) => void
};

const INCR_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return count`;

function headerValue(headers: Headers | undefined, name: string): string | undefined {
  const raw = headers?.[name] ?? headers?.[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === 'string' ? raw : undefined;
}

function clientIp(req: RateLimitRequest): string {
  const raw = headerValue(req.headers, 'x-forwarded-for');
  if (raw?.trim()) return raw.split(',')[0]!.trim();
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 32);

/** Which bucket a request counts against. Pure: tokens are not validated here. */
export function resolveRateTier(req: RateLimitRequest): { tier: RateTier; identity: string; max: number } {
  const path = req.path || '/';
  const pick = (tier: RateTier, identity: string) => ({ tier, identity, max: RATE_LIMITS[tier] });
  if (path.startsWith('/auth/')) return pick('auth', clientIp(req));

  const authorization = headerValue(req.headers, 'authorization');
  const bearer = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : undefined;

  const clientHeader = headerValue(req.headers, 'x-client-token')?.trim();
  const clientToken = clientHeader?.startsWith('otc_') ? clientHeader : bearer?.startsWith('otc_') ? bearer : undefined;
  if (clientToken) return pick('client', digest(clientToken));

  const apiKeyHeader = headerValue(req.headers, 'x-api-key')?.trim();
  const apiKey = apiKeyHeader?.startsWith('ot_') ? apiKeyHeader : bearer?.startsWith('ot_') ? bearer : undefined;
  if (apiKey) return pick('apikey', digest(apiKey));

  const cookieAccess = typeof req.cookies?.auth_access_token === 'string' ? req.cookies.auth_access_token : undefined;
  const cookieHeader = headerValue(req.headers, 'cookie');
  const fromCookie = cookieAccess
    || (cookieHeader ? /(?:^|;\s*)auth_access_token=([^;]+)/.exec(cookieHeader)?.[1] : undefined);
  const jwt = bearer || fromCookie;
  if (jwt) return pick('jwt', digest(jwt));

  return pick('anon', clientIp(req));
}

export function isRateLimitExempt(path: string): boolean {
  return path === '/health' || path.startsWith('/webhooks/') || path.startsWith('/uploads/');
}

const REDIS_DOWN_LOG_EVERY_MS = 30_000;

export function createRateLimitMiddleware(
  store: RateLimitStore,
  logger: RateLimitLogger,
  now: () => number = Date.now,
) {
  let lastRedisDownLog = 0;

  return async (req: RateLimitRequest, res: RateLimitResponse, next: () => void) => {
    const path = req.path || '/';
    if (isRateLimitExempt(path)) {
      next();
      return;
    }
    const { tier, identity, max } = resolveRateTier(req);
    const at = now();
    const window = Math.floor(at / RATE_WINDOW_MS);
    const resetSeconds = Math.max(1, Math.ceil(((window + 1) * RATE_WINDOW_MS - at) / 1000));

    let count: number;
    try {
      count = Number(await store.eval(INCR_SCRIPT, 1, `ot:rl:${tier}:${identity}:${window}`, RATE_WINDOW_MS));
    } catch (error) {
      if (at - lastRedisDownLog >= REDIS_DOWN_LOG_EVERY_MS) {
        lastRedisDownLog = at;
        logger.warn('security.rate_limit.redis_down', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      next();
      return;
    }

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - count)));
    res.setHeader('RateLimit-Reset', String(resetSeconds));
    if (count > max) {
      if (count === max + 1) logger.warn('security.rate_limit', { tier, path, max });
      res.setHeader('Retry-After', String(resetSeconds));
      res.status(429).json({ message: 'Too many requests' });
      return;
    }
    next();
  };
}
