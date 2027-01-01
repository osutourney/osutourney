import { createHash, timingSafeEqual } from 'node:crypto';
import { resolveClientIp } from './client-ip.js';

/**
 * Fixed-window rate limit shared by every API replica through Redis.
 * Key: `ot:rl:<tier>:<identity>:<window>`; one Lua call does INCR + PEXPIRE atomically.
 * Redis down → fail open (the request passes) and `security.rate_limit.redis_down` is logged.
 */

export type RateTier = 'auth' | 'anon' | 'apikey' | 'client' | 'jwt' | 'web' | 'visitor';

export const RATE_LIMITS: Record<RateTier, number> = {
  auth: 30,
  anon: 60,
  apikey: 60,
  client: 180,
  jwt: 300,
  /** The web server reading for its shared cache: one bucket for all of it. */
  web: 6000,
  /** The web server rendering pages for one visitor, those loaded on hover included. */
  visitor: 300,
};

export const RATE_WINDOW_MS = 60_000;

/**
 * Tokens are not verified here, so a made up one opens a fresh bucket. All the tokens of one
 * address also share this ceiling, set above what several people behind one router send.
 */
export const CREDENTIALS_PER_IP_LIMIT = 1800;

const CREDENTIAL_TIERS: RateTier[] = ['client', 'apikey', 'jwt'];

export const WEB_TOKEN_HEADER = 'x-web-token';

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
  return resolveClientIp({
    forwardedFor: headerValue(req.headers, 'x-forwarded-for'),
    cfConnectingIp: headerValue(req.headers, 'cf-connecting-ip'),
    peer: req.ip || req.socket?.remoteAddress,
  }) ?? 'unknown';
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 32);

/** The first of the header or bearer credential that carries the prefix. */
const withPrefix = (prefix: string, ...values: Array<string | undefined>) =>
  values.find((value) => value?.startsWith(prefix));

function isWebServer(req: RateLimitRequest, webToken: string): boolean {
  const sent = headerValue(req.headers, WEB_TOKEN_HEADER);
  if (!webToken || !sent) return false;
  return timingSafeEqual(createHash('sha256').update(sent).digest(), createHash('sha256').update(webToken).digest());
}

/**
 * Which bucket a request counts against. Pure: tokens are not validated here, except
 * `webToken` (`WEB_API_TOKEN`), which only our web server knows. It sends the proxy headers of
 * its visitor (`x-visitor-*`) when it renders for one person, and nothing when it fills its cache.
 */
export function resolveRateTier(
  req: RateLimitRequest,
  webToken = '',
): { tier: RateTier; identity: string; max: number } {
  const path = req.path || '/';
  const pick = (tier: RateTier, identity: string) => ({ tier, identity, max: RATE_LIMITS[tier] });
  if (isWebServer(req, webToken)) {
    const visitor = resolveClientIp({
      forwardedFor: headerValue(req.headers, 'x-visitor-forwarded-for'),
      cfConnectingIp: headerValue(req.headers, 'x-visitor-cf-ip'),
    });
    return visitor ? pick('visitor', visitor) : pick('web', 'shared');
  }
  if (path.toLowerCase().startsWith('/auth/')) return pick('auth', clientIp(req));

  const authorization = headerValue(req.headers, 'authorization');
  const bearer = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : undefined;

  const clientHeader = headerValue(req.headers, 'x-client-token')?.trim();
  const clientToken = withPrefix('otc_', clientHeader, bearer);
  if (clientToken) return pick('client', digest(clientToken));

  const apiKeyHeader = headerValue(req.headers, 'x-api-key')?.trim();
  const apiKey = withPrefix('ot_', apiKeyHeader, bearer);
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
  webToken = '',
) {
  let lastRedisDownLog = 0;

  return async (req: RateLimitRequest, res: RateLimitResponse, next: () => void) => {
    const path = req.path || '/';
    if (isRateLimitExempt(path)) {
      next();
      return;
    }
    const { tier, identity, max } = resolveRateTier(req, webToken);
    const at = now();
    const window = Math.floor(at / RATE_WINDOW_MS);
    const resetSeconds = Math.max(1, Math.ceil(((window + 1) * RATE_WINDOW_MS - at) / 1000));

    let count: number;
    let fromAddress = 0;
    try {
      count = Number(await store.eval(INCR_SCRIPT, 1, `ot:rl:${tier}:${identity}:${window}`, RATE_WINDOW_MS));
      if (CREDENTIAL_TIERS.includes(tier)) {
        fromAddress = Number(await store.eval(INCR_SCRIPT, 1, `ot:rl:credentials:${clientIp(req)}:${window}`, RATE_WINDOW_MS));
      }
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
    if (count > max || fromAddress > CREDENTIALS_PER_IP_LIMIT) {
      if (count === max + 1 || fromAddress === CREDENTIALS_PER_IP_LIMIT + 1) {
        logger.warn('security.rate_limit', { tier, path, max });
      }
      res.setHeader('Retry-After', String(resetSeconds));
      res.status(429).json({ message: 'Too many requests' });
      return;
    }
    next();
  };
}
