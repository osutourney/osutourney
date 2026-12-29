import { describe, expect, it, vi } from 'vitest';
import {
  createRateLimitMiddleware,
  CREDENTIALS_PER_IP_LIMIT,
  RATE_WINDOW_MS,
  resolveRateTier,
  type RateLimitResponse,
  type RateLimitStore,
} from './rate-limit.js';

/** In-memory stand-in for the Lua INCR + PEXPIRE script, shared like Redis would be. */
function memoryStore() {
  const counts = new Map<string, number>();
  const store: RateLimitStore = {
    eval: vi.fn(async (_script: string, _keys: number, key: string | number) => {
      const next = (counts.get(String(key)) ?? 0) + 1;
      counts.set(String(key), next);
      return next;
    }),
  };
  return { store, counts };
}

function response() {
  const headers: Record<string, string> = {};
  const json = vi.fn();
  const res: RateLimitResponse = {
    setHeader: (name, value) => {
      headers[name] = value;
    },
    status: vi.fn(() => ({ json })),
  };
  return { res, headers, json };
}

const logger = () => ({ warn: vi.fn() });

describe('resolveRateTier', () => {
  it('maps each credential to its tier', () => {
    expect(resolveRateTier({ path: '/auth/osu', ip: '1.1.1.1' })).toMatchObject({ tier: 'auth', max: 30 });
    expect(resolveRateTier({ path: '/site/x', ip: '1.1.1.1' })).toMatchObject({ tier: 'anon', identity: '1.1.1.1', max: 60 });
    expect(resolveRateTier({ path: '/site/x', headers: { 'x-client-token': 'otc_a' } })).toMatchObject({ tier: 'client', max: 180 });
    expect(resolveRateTier({ path: '/site/x', headers: { authorization: 'Bearer otc_a' } })).toMatchObject({ tier: 'client' });
    expect(resolveRateTier({ path: '/site/x', headers: { 'x-api-key': 'ot_a' } })).toMatchObject({ tier: 'apikey', max: 60 });
    expect(resolveRateTier({ path: '/site/x', headers: { authorization: 'Bearer jwt' } })).toMatchObject({ tier: 'jwt', max: 300 });
    expect(resolveRateTier({ path: '/site/x', headers: { cookie: 'a=b; auth_access_token=t' } })).toMatchObject({ tier: 'jwt' });
  });

  it('never puts the raw token in the key', () => {
    const { identity } = resolveRateTier({ path: '/x', headers: { 'x-client-token': 'otc_secret' } });
    expect(identity).not.toContain('otc_secret');
  });

  it('uses the forwarded address written by the proxy, not one sent by the client', () => {
    expect(resolveRateTier({ path: '/x', headers: { 'x-forwarded-for': '9.9.9.9, 10.0.0.1' } }).identity).toBe('10.0.0.1');
  });

  it('counts the web server apart from anonymous clients', () => {
    const visitor = { 'x-visitor-forwarded-for': '172.70.1.2', 'x-visitor-cf-ip': '203.0.113.7' };
    const web = (headers: Record<string, string>) =>
      resolveRateTier({ path: '/bbx/x', ip: '1.1.1.1', headers }, 'secret');
    expect(web({ 'x-web-token': 'secret' })).toMatchObject({ tier: 'web' });
    expect(web({ 'x-web-token': 'secret', ...visitor })).toMatchObject({ tier: 'visitor', identity: '203.0.113.7' });
    expect(web({ 'x-web-token': 'wrong', ...visitor })).toMatchObject({ tier: 'anon', identity: '1.1.1.1' });
    expect(web(visitor)).toMatchObject({ tier: 'anon', identity: '1.1.1.1' });
  });

  it('never accepts an empty web token', () => {
    expect(resolveRateTier({ path: '/x', ip: '1.1.1.1', headers: { 'x-web-token': '' } }, '')).toMatchObject({ tier: 'anon' });
  });
});

describe('createRateLimitMiddleware', () => {
  const t0 = 10 * RATE_WINDOW_MS + 15_000;

  it('sets headers, then answers 429 with Retry-After past the limit', async () => {
    const { store } = memoryStore();
    const log = logger();
    const limit = createRateLimitMiddleware(store, log, () => t0);
    const req = { path: '/site/x', headers: { 'x-client-token': 'otc_a' } };
    const next = vi.fn();
    for (let i = 0; i < 180; i += 1) await limit(req, response().res, next);
    expect(next).toHaveBeenCalledTimes(180);

    const last = response();
    await limit(req, last.res, next);
    expect(next).toHaveBeenCalledTimes(180);
    expect(last.res.status).toHaveBeenCalledWith(429);
    expect(last.headers).toMatchObject({ 'RateLimit-Limit': '180', 'RateLimit-Remaining': '0', 'Retry-After': '45' });
    expect(log.warn).toHaveBeenCalledWith('security.rate_limit', expect.objectContaining({ tier: 'client' }));
  });

  it('shares one counter between instances (replicas) and resets per window', async () => {
    const { store, counts } = memoryStore();
    const a = createRateLimitMiddleware(store, logger(), () => t0);
    const b = createRateLimitMiddleware(store, logger(), () => t0);
    const req = { path: '/site/x', ip: '2.2.2.2' };
    await a(req, response().res, vi.fn());
    await b(req, response().res, vi.fn());
    expect(counts.get('ot:rl:anon:2.2.2.2:10')).toBe(2);

    const later = createRateLimitMiddleware(store, logger(), () => t0 + RATE_WINDOW_MS);
    const res = response();
    await later(req, res.res, vi.fn());
    expect(counts.get('ot:rl:anon:2.2.2.2:11')).toBe(1);
    expect(res.headers['RateLimit-Remaining']).toBe('59');
  });

  it('fails open and logs when Redis is down', async () => {
    const store: RateLimitStore = { eval: vi.fn(async () => { throw new Error('ECONNREFUSED'); }) };
    const log = logger();
    const limit = createRateLimitMiddleware(store, log, () => t0);
    const next = vi.fn();
    await limit({ path: '/site/x' }, response().res, next);
    await limit({ path: '/site/x' }, response().res, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalledWith('security.rate_limit.redis_down', { error: 'ECONNREFUSED' });
  });

  it('skips exempt paths without touching Redis', async () => {
    const { store } = memoryStore();
    const limit = createRateLimitMiddleware(store, logger(), () => t0);
    const next = vi.fn();
    await limit({ path: '/health' }, response().res, next);
    await limit({ path: '/webhooks/paddle' }, response().res, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(store.eval).not.toHaveBeenCalled();
  });
});

describe('made up tokens', () => {
  it('share the ceiling of their address', async () => {
    const counts = new Map<string, number>();
    const store = {
      eval: async (...args: unknown[]) => {
        const key = String(args[2]);
        const next = (counts.get(key) ?? (key.includes(':credentials:') ? CREDENTIALS_PER_IP_LIMIT : 0)) + 1;
        counts.set(key, next);
        return next;
      },
    };
    const status = vi.fn(() => ({ json: () => undefined }));
    const next = vi.fn();
    const middleware = createRateLimitMiddleware(store as never, { warn: () => undefined } as never);
    await middleware(
      { path: '/bbx', headers: { authorization: 'Bearer made-up' } } as never,
      { setHeader: () => undefined, status } as never,
      next,
    );
    expect(status).toHaveBeenCalledWith(429);
    expect(next).not.toHaveBeenCalled();
  });
});
