import { describe, expect, it } from 'vitest';
import {
  buildCorsOptions,
  cookieHeaderHasSession,
  corsOriginList,
  decideCors,
  DESKTOP_CORS_ORIGINS,
  isAllowedCorsOrigin,
  loadApiEnv,
  loadWorkerEnv,
  loadWsEnv,
  trustedOriginList,
} from './index.js';

describe('what each process validates', () => {
  const production = { NODE_ENV: 'production', DATABASE_READ_URL: 'postgres://u:strong@db/x', DATABASE_WRITE_URL: 'postgres://u:strong@db/x' };

  it('asks the worker for no sign-in or encryption secret', () => {
    expect(() => loadWorkerEnv(production)).not.toThrow();
    expect(loadWorkerEnv(production)).not.toHaveProperty('JWT_SECRET');
  });

  it('fails closed for the processes that read them', () => {
    expect(() => loadWsEnv(production)).toThrow(/JWT_SECRET[\s\S]*TOKEN_ENCRYPTION_KEY|TOKEN_ENCRYPTION_KEY[\s\S]*JWT_SECRET/);
    expect(() => loadApiEnv(production)).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });
});

describe('loadApiEnv', () => {
  it('applies defaults', () => {
    const env = loadApiEnv({});
    expect(env.REGION).toBe('local');
    expect(env.API_PORT).toBe(3000);
  });

  it('parses ports', () => {
    const env = loadApiEnv({ API_PORT: '4000' });
    expect(env.API_PORT).toBe(4000);
  });

  it('defaults jwt and staging flags', () => {
    const env = loadApiEnv({});
    expect(env.JWT_SECRET.length).toBeGreaterThan(0);
    expect(env.STAGING_ACCESS_ENABLED).toBe(false);
  });

  it('defaults media storage to local driver', () => {
    const env = loadApiEnv({});
    expect(env.STORAGE_DRIVER).toBe('local');
    expect(env.STORAGE_PUBLIC_BASE_URL).toBe('/uploads');
  });

  it('defaults Paddle API URL to sandbox', () => {
    const env = loadApiEnv({});
    expect(env.PADDLE_API_URL).toBe('https://sandbox-api.paddle.com');
  });

  const prodTokenKey = Buffer.alloc(32, 7).toString('base64');

  it('rejects weak jwt in production', () => {
    expect(() => loadApiEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'dev-jwt-secret-change-me',
      TOKEN_ENCRYPTION_KEY: prodTokenKey,
      DATABASE_WRITE_URL: 'postgres://u:strongpass@db:5432/osutourney',
      DATABASE_READ_URL: 'postgres://u:strongpass@db:5432/osutourney',
    })).toThrow();
  });

  it('rejects missing TOKEN_ENCRYPTION_KEY in production', () => {
    expect(() => loadApiEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'x'.repeat(32),
      LOG_LEVEL: 'info',
    })).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });

  it('rejects TOKEN_ENCRYPTION_KEY that is not 32 bytes in production', () => {
    expect(() => loadApiEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'x'.repeat(32),
      TOKEN_ENCRYPTION_KEY: Buffer.from('too-short').toString('base64'),
      LOG_LEVEL: 'info',
    })).toThrow(/32 bytes/);
  });

  it('accepts strong production secrets without DB when localhost defaults', () => {
    const env = loadApiEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'x'.repeat(32),
      TOKEN_ENCRYPTION_KEY: prodTokenKey,
      LOG_LEVEL: 'info',
    });
    expect(env.NODE_ENV).toBe('production');
  });

  it('rejects weak remote database credentials in production', () => {
    expect(() => loadApiEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'x'.repeat(32),
      TOKEN_ENCRYPTION_KEY: prodTokenKey,
      DATABASE_WRITE_URL: 'postgres://osutourney:change-me@postgres:5432/osutourney',
      DATABASE_READ_URL: 'postgres://osutourney:change-me@postgres:5432/osutourney',
      LOG_LEVEL: 'info',
    })).toThrow();
  });

  it('builds cors origin list', () => {
    const env = loadApiEnv({
      FRONTEND_URL: 'https://osutourney.com/',
      CORS_ORIGINS: 'https://www.osutourney.com/, https://osutourney.com',
    });
    expect(corsOriginList(env)).toEqual([
      'https://osutourney.com',
      'https://www.osutourney.com',
    ]);
  });

  it('includes desktop origins in trustedOriginList and buildCorsOptions', () => {
    const env = loadApiEnv({ FRONTEND_URL: 'https://osutourney.com' });
    const trusted = trustedOriginList(env);
    for (const desktopOrigin of DESKTOP_CORS_ORIGINS) {
      expect(trusted).toContain(desktopOrigin);
      expect(isAllowedCorsOrigin(desktopOrigin, env)).toBe(true);
    }
    expect(isAllowedCorsOrigin('https://evil.example', env)).toBe(false);

    const opts = buildCorsOptions(env);
    expect(opts.credentials).toBe(true);
    let allowed: boolean | string | undefined;
    opts.origin('https://osutourney.com', (_err, ok) => { allowed = ok; });
    expect(allowed).toBe('https://osutourney.com');
    opts.origin('tauri://localhost', (_err, ok) => { allowed = ok; });
    expect(allowed).toBe('tauri://localhost');
    opts.origin('https://evil.example', (err, ok) => {
      expect(err).toBeNull();
      allowed = ok;
    });
    expect(allowed).toBe(false);

    const publicOpts = buildCorsOptions(env, {
      allowPublicApiOrigin: () => true,
    });
    publicOpts.origin('https://integration.example', (_err, ok) => { allowed = ok; });
    expect(allowed).toBe('https://integration.example');
  });

  it('reflects untrusted origins only without session cookies', () => {
    const env = loadApiEnv({ FRONTEND_URL: 'https://osutourney.com' });
    expect(cookieHeaderHasSession('auth_access_token=abc')).toBe(true);
    expect(decideCors('https://evil.example', 'auth_access_token=abc', env).allow).toBe(false);
    const open = decideCors('https://integration.example', undefined, env);
    expect(open).toMatchObject({ allow: true, credentials: false, publicApi: true });
  });
});

