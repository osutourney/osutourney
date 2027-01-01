import { z } from 'zod';

const weakJwtSecrets = new Set([
  'dev-jwt-secret-change-me',
  'dev-only-change-me',
  'change-me',
  'secret',
]);

const weakDbMarkers = ['osutourney:osutourney@', 'change-me', 'postgres:postgres@'];

const envBool = z.preprocess(
  (value) => value === true || value === 'true' || value === '1',
  z.boolean(),
);

const fields = {
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  REGION: z.string().min(1).default('local'),
  DATABASE_WRITE_URL: z
    .string()
    .min(1)
    .default('postgres://osutourney:osutourney@localhost:5432/osutourney'),
  DATABASE_READ_URL: z
    .string()
    .min(1)
    .default('postgres://osutourney:osutourney@localhost:5432/osutourney'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  /** Where beatmap sets are downloaded from to build mappacks. */
  MAPPACK_MIRROR_URL: z.string().default(''),
  STORAGE_ROOT: z.string().min(1).default('./storage'),
  STORAGE_PUBLIC_BASE_URL: z.string().default('/uploads'),
  /** `blobgate` in production; `local` writes to STORAGE_ROOT (development). */
  STORAGE_DRIVER: z.enum(['local', 'blobgate']).default('local'),
  BLOBGATE_URL: z.string().default(''),
  BLOBGATE_APP: z.string().default(''),
  /** Write-only token of the app; public reads use another one (`cdn` service). */
  BLOBGATE_TOKEN: z.string().default(''),
  API_PORT: z.coerce.number().int().positive().default(3000),
  WS_PORT: z.coerce.number().int().positive().default(3001),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  JWT_SECRET: z.string().min(1).default('dev-jwt-secret-change-me'),
  /** 32-byte key as base64 (AES-256-GCM for OAuth tokens at rest). */
  TOKEN_ENCRYPTION_KEY: z.string().default(''),
  /**
   * Shared by api and web: the web server sends it so its reads do not share one anonymous
   * rate limit. Empty = the web counts as one more anonymous client.
   */
  WEB_API_TOKEN: z.string().default(''),
  JWT_ACCESS_TTL: z.string().regex(/^\d+(s|m|h|d)?$/).default('15m'),
  JWT_REFRESH_TTL: z.string().regex(/^\d+(s|m|h|d)?$/).default('30d'),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  /** Where browsers reach the API: links the API hands out to download from it. */
  API_PUBLIC_URL: z.string().url().default('http://localhost:3000'),
  /** Comma-separated extra CORS origins (optional). */
  CORS_ORIGINS: z.string().default(''),
  DISCORD_CLIENT_ID: z.string().default(''),
  DISCORD_CLIENT_SECRET: z.string().default(''),
  DISCORD_REDIRECT_URI: z.string().default('http://localhost:3000/auth/discord/callback'),
  /** Hex Public Key from Discord Developer Portal → General Information (interactions Ed25519). */
  DISCORD_PUBLIC_KEY: z.string().default(''),
  OSU_CLIENT_ID: z.string().default(''),
  OSU_CLIENT_SECRET: z.string().default(''),
  OSU_REDIRECT_URI: z.string().default('http://localhost:3000/auth/osu/callback'),
  PADDLE_API_KEY: z.string().default(''),
  PADDLE_WEBHOOK_SECRET: z.string().default(''),
  /** Public client-side token of the same Paddle account (`live_…` or `test_…`). */
  PADDLE_CLIENT_TOKEN: z.string().default(''),
  PADDLE_API_URL: z.string().default('https://sandbox-api.paddle.com'),
  /** Paddle catalog: one-time price ids of the 1, 3 and 10 edition packs. */
  BILLING_PRICE_EDITION_1: z.string().default(''),
  BILLING_PRICE_EDITION_3: z.string().default(''),
  BILLING_PRICE_EDITION_10: z.string().default(''),
  DISCORD_BOT_TOKEN: z.string().default(''),
  /** On API boot, PUT slash commands to Discord when the catalog hash changes (see bot-commands.md). */
  DISCORD_SYNC_COMMANDS_ON_START: envBool.default(true),
  /** Optional comma-separated guild ids for guild-scoped command sync (instant propagation). */
  DISCORD_COMMANDS_GUILD_IDS: z.string().default(''),
  /** Optional OAuth redirect for bot invite flow (`GET /discord/bot/invite`). */
  DISCORD_BOT_REDIRECT_URL: z.string().default(''),
  /**
   * Optional JSON override for `GET /referee/releases`.
   * Prefer the rich catalog: `{ latest, versions: [{ version, assets: [{ os, format, label, url, arch? }] }] }`.
   * Also accepts legacy `[{version,url}]` or `{ "1.0.0": "https://..." }`.
   */
  REFEREE_RELEASES: z.string().default(''),
  REFEREE_LATEST_VERSION: z.string().default(''),
  REFEREE_DOWNLOAD_URL: z.string().default(''),
  /** GitHub `owner/repo` used when `REFEREE_RELEASES` is empty (desktop installers). */
  REFEREE_GITHUB_REPO: z.string().default('osutourney/osutourney'),
  /** Tag prefix for desktop releases (`referee-v0.1.0`). */
  REFEREE_RELEASE_TAG_PREFIX: z.string().default('referee-v'),
  /** Optional token for private repos / higher GitHub API rate limits. */
  REFEREE_GITHUB_TOKEN: z.string().default(''),
  /**
   * Semver floor for the desktop Referee app. Builds below this must force-update
   * (`GET /referee/desktop-policy`). Empty = no hard gate.
   */
  REFEREE_MIN_SUPPORTED_VERSION: z.string().default(''),
  /** Fallback token alias (Actions often expose `GITHUB_TOKEN`). */
  GITHUB_TOKEN: z.string().default(''),
  /** osu! IRC username for apps/bancho (https://osu.ppy.sh/p/irc) */
  BANCHO_USERNAME: z.string().default(''),
  BANCHO_PASSWORD: z.string().default(''),
  BANCHO_API_KEY: z.string().default(''),
  /** Force Fake IRC (`@osutourney/autoreferee`) even when credentials are set */
  BANCHO_FAKE: envBool.default(false),
  /** gateway = single IRC connection; worker = sticky lobby logic */
  BANCHO_ROLE: z.enum(['gateway', 'worker', 'all']).default('all'),
  /** Which queues a worker process consumes; production runs one service per role. */
  WORKER_ROLE: z.enum(['jobs', 'discord', 'ratings', 'all']).default('all'),
  BANCHO_WORKER_ID: z.string().default(''),
  /** Set by the host or Swarm; names a Bancho worker when `BANCHO_WORKER_ID` is unset. */
  HOSTNAME: z.string().optional(),
  /** The Windows counterpart of `HOSTNAME`. */
  COMPUTERNAME: z.string().optional(),
  BANCHO_ACCOUNT_ID: z.string().default('default'),
  BANCHO_MAX_CONCURRENT_LOBBIES: z.coerce.number().int().positive().default(4),
  /** HTTP health port for Swarm/compose healthchecks (GET /health). */
  BANCHO_HEALTH_PORT: z.coerce.number().int().positive().default(3010),
  STAGING_ACCESS_ENABLED: envBool.default(false),
};

/**
 * What production refuses to start with. Each check runs only in a process that reads the setting.
 */
function productionChecks(env: Partial<Env>, ctx: z.RefinementCtx): void {
  if (env.NODE_ENV !== 'production') return;

  if (env.JWT_SECRET !== undefined && (weakJwtSecrets.has(env.JWT_SECRET) || env.JWT_SECRET.length < 32)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['JWT_SECRET'],
      message: 'production requires a strong JWT_SECRET (min 32 chars, not a known default)',
    });
  }

  // A fake IRC answers every command: matches would look refereed while no room exists.
  if (env.BANCHO_FAKE === true) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['BANCHO_FAKE'], message: 'production rejects BANCHO_FAKE' });
  }

  // Fail-closed: a process that reads secrets at rest needs their AES key.
  if (env.TOKEN_ENCRYPTION_KEY === '') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['TOKEN_ENCRYPTION_KEY'],
      message: 'production requires TOKEN_ENCRYPTION_KEY (32-byte key as base64)',
    });
  } else if (env.TOKEN_ENCRYPTION_KEY !== undefined) {
    try {
      const raw = Buffer.from(env.TOKEN_ENCRYPTION_KEY, 'base64');
      if (raw.length !== 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['TOKEN_ENCRYPTION_KEY'],
          message: 'TOKEN_ENCRYPTION_KEY must decode to 32 bytes (base64)',
        });
      }
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['TOKEN_ENCRYPTION_KEY'],
        message: 'TOKEN_ENCRYPTION_KEY must be valid base64',
      });
    }
  }

  for (const [path, url] of [
    ['DATABASE_WRITE_URL', env.DATABASE_WRITE_URL],
    ['DATABASE_READ_URL', env.DATABASE_READ_URL],
  ] as const) {
    // Skip localhost defaults. Reject weak creds on real hosts.
    if (url === undefined) continue;
    const isLocal = url.includes('@localhost') || url.includes('@127.0.0.1');
    if (!isLocal && weakDbMarkers.some((marker) => url.includes(marker))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [path],
        message: `production rejects weak default database credentials in ${path}`,
      });
    }
  }

  if (env.LOG_LEVEL === 'debug') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['LOG_LEVEL'],
      message: 'production must not use LOG_LEVEL=debug',
    });
  }
}

type Env = z.infer<z.ZodObject<typeof fields>>;

/** Validates only what one process reads, with the production checks of those settings. */
function processEnv<const K extends keyof Env>(keys: readonly K[]) {
  const picked = Object.fromEntries(['NODE_ENV' as const, ...keys].map((key) => [key, fields[key]]));
  const schema = z.object(picked).superRefine((env, ctx) => productionChecks(env as Partial<Env>, ctx));
  return (source: NodeJS.ProcessEnv = process.env) => schema.parse(source) as Pick<Env, K | 'NODE_ENV'>;
}

export const loadApiEnv = processEnv([
  'API_PORT', 'API_PUBLIC_URL', 'BANCHO_ACCOUNT_ID', 'BANCHO_MAX_CONCURRENT_LOBBIES', 'BILLING_PRICE_EDITION_1', 'BILLING_PRICE_EDITION_10', 'BILLING_PRICE_EDITION_3', 'BLOBGATE_APP',
  'BLOBGATE_TOKEN', 'BLOBGATE_URL', 'CORS_ORIGINS', 'DATABASE_READ_URL', 'DATABASE_WRITE_URL',
  'DISCORD_BOT_REDIRECT_URL', 'DISCORD_BOT_TOKEN', 'DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET',
  'DISCORD_COMMANDS_GUILD_IDS', 'DISCORD_PUBLIC_KEY', 'DISCORD_REDIRECT_URI', 'DISCORD_SYNC_COMMANDS_ON_START',
  'FRONTEND_URL', 'GITHUB_TOKEN', 'JWT_ACCESS_TTL', 'JWT_REFRESH_TTL', 'JWT_SECRET', 'LOG_LEVEL', 'OSU_CLIENT_ID',
  'OSU_CLIENT_SECRET', 'OSU_REDIRECT_URI', 'PADDLE_API_KEY', 'PADDLE_API_URL', 'PADDLE_CLIENT_TOKEN',
  'PADDLE_WEBHOOK_SECRET', 'REDIS_URL', 'REFEREE_DOWNLOAD_URL', 'REFEREE_GITHUB_REPO', 'REFEREE_GITHUB_TOKEN',
  'REFEREE_LATEST_VERSION', 'REFEREE_MIN_SUPPORTED_VERSION', 'REFEREE_RELEASES', 'REFEREE_RELEASE_TAG_PREFIX',
  'REGION', 'STAGING_ACCESS_ENABLED', 'STORAGE_DRIVER', 'STORAGE_PUBLIC_BASE_URL', 'STORAGE_ROOT',
  'TOKEN_ENCRYPTION_KEY', 'WEB_API_TOKEN',
]);
export type ApiEnv = ReturnType<typeof loadApiEnv>;

export const loadWsEnv = processEnv([
  'CORS_ORIGINS', 'DATABASE_READ_URL', 'DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'FRONTEND_URL', 'JWT_ACCESS_TTL',
  'JWT_REFRESH_TTL', 'JWT_SECRET', 'LOG_LEVEL', 'REDIS_URL', 'REGION', 'TOKEN_ENCRYPTION_KEY', 'WS_PORT',
]);
export type WsEnv = ReturnType<typeof loadWsEnv>;

export const loadWorkerEnv = processEnv([
  'BANCHO_MAX_CONCURRENT_LOBBIES', 'BILLING_PRICE_EDITION_1', 'BILLING_PRICE_EDITION_10', 'BILLING_PRICE_EDITION_3', 'BLOBGATE_APP', 'BLOBGATE_TOKEN', 'BLOBGATE_URL',
  'DATABASE_READ_URL', 'DATABASE_WRITE_URL', 'DISCORD_BOT_TOKEN', 'FRONTEND_URL', 'LOG_LEVEL', 'MAPPACK_MIRROR_URL',
  'OSU_CLIENT_ID', 'OSU_CLIENT_SECRET', 'PADDLE_API_KEY', 'PADDLE_API_URL', 'PADDLE_CLIENT_TOKEN', 'PADDLE_WEBHOOK_SECRET',
  'REDIS_URL', 'REGION', 'STORAGE_DRIVER', 'STORAGE_PUBLIC_BASE_URL', 'STORAGE_ROOT', 'WORKER_ROLE',
]);
export type WorkerEnv = ReturnType<typeof loadWorkerEnv>;

export const loadBanchoEnv = processEnv([
  'BANCHO_ACCOUNT_ID', 'BANCHO_FAKE', 'BANCHO_HEALTH_PORT', 'BANCHO_MAX_CONCURRENT_LOBBIES', 'BANCHO_PASSWORD',
  'BANCHO_ROLE', 'BANCHO_USERNAME', 'BANCHO_WORKER_ID', 'COMPUTERNAME', 'DATABASE_READ_URL', 'DATABASE_WRITE_URL',
  'HOSTNAME', 'LOG_LEVEL', 'OSU_CLIENT_ID', 'OSU_CLIENT_SECRET', 'REDIS_URL', 'REGION', 'TOKEN_ENCRYPTION_KEY',
]);
export type BanchoEnv = ReturnType<typeof loadBanchoEnv>;

export const DESKTOP_CORS_ORIGINS = [
  'http://tauri.localhost',
  'https://tauri.localhost',
  'tauri://localhost',
  'http://localhost:1420',
  'http://127.0.0.1:1420',
] as const;

type CorsEnv = Pick<Env, 'FRONTEND_URL' | 'CORS_ORIGINS'>;

function normalizeOrigin(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

export function corsOriginList(env: CorsEnv): string[] {
  const extras = env.CORS_ORIGINS.split(',').map(normalizeOrigin).filter(Boolean);
  return Array.from(new Set([normalizeOrigin(env.FRONTEND_URL), ...extras]));
}

/** Browser origins (`corsOriginList`) plus desktop Tauri origins. */
export function trustedOriginList(env: CorsEnv): string[] {
  return Array.from(new Set([...corsOriginList(env), ...DESKTOP_CORS_ORIGINS]));
}

export function isAllowedCorsOrigin(
  origin: string | undefined,
  env: CorsEnv,
): boolean {
  if (!origin) return true;
  return trustedOriginList(env).includes(normalizeOrigin(origin));
}

/** Session cookie names used to detect browser JWT sessions (CSRF boundary). */
export const SESSION_COOKIE_NAMES = ['auth_access_token', 'auth_refresh_token'] as const;

export function cookieHeaderHasSession(cookieHeader: string | undefined | null): boolean {
  if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) return false;
  return SESSION_COOKIE_NAMES.some((name) => {
    const re = new RegExp(`(?:^|;\\s*)${name}=`);
    return re.test(cookieHeader);
  });
}

export type CorsDecision =
  | { allow: false }
  | { allow: true; origin: string | null; credentials: boolean; publicApi: boolean };

/**
 * Dual CORS:
 * - Trusted allowlist origins → reflect + credentials (cookie sessions).
 * - Other origins → reflect only when the request carries no session cookies
 *   (API key / server-to-server). Credentials stay false.
 */
export function decideCors(
  origin: string | undefined,
  cookieHeader: string | undefined | null,
  env: CorsEnv,
): CorsDecision {
  if (!origin) return { allow: true, origin: null, credentials: false, publicApi: false };
  const normalized = normalizeOrigin(origin);
  if (trustedOriginList(env).includes(normalized)) {
    return { allow: true, origin, credentials: true, publicApi: false };
  }
  if (cookieHeaderHasSession(cookieHeader)) {
    return { allow: false };
  }
  return { allow: true, origin, credentials: false, publicApi: true };
}

export const CORS_TRUSTED_HEADERS = [
  'Authorization',
  'Content-Type',
  'Accept',
  'Origin',
  'X-Requested-With',
  'X-Api-Key',
  'X-Client-Token',
] as const;

export const CORS_PUBLIC_API_HEADERS = [
  'Authorization',
  'X-Api-Key',
  'X-Client-Token',
  'Content-Type',
  'If-None-Match',
] as const;

/** Response headers browsers may read (downloads, rate limit, conditional GETs). */
export const CORS_EXPOSED_HEADERS = [
  'Content-Disposition',
  'ETag',
  'RateLimit-Limit',
  'RateLimit-Remaining',
  'RateLimit-Reset',
  'Retry-After',
] as const;

export const CORS_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;

/**
 * Shared CORS config for HTTP (`apps/api`) and Socket.io (`apps/ws`).
 * Trusted origins keep credentials. Untrusted origins are reflected only when
 * callers pass `allowPublicApiOrigin` (no session cookies) — default false for
 * the static Socket.io options path; HTTP uses `applyCorsHeaders` instead.
 */
export function buildCorsOptions(
  env: CorsEnv,
  options: { allowPublicApiOrigin?: (origin: string) => boolean } = {},
) {
  const allowed = new Set(trustedOriginList(env));
  return {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean | string) => void,
    ) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalized = normalizeOrigin(origin);
      if (allowed.has(normalized)) {
        callback(null, origin);
        return;
      }
      if (options.allowPublicApiOrigin?.(origin)) {
        callback(null, origin);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: [...CORS_METHODS],
    allowedHeaders: [...CORS_TRUSTED_HEADERS],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 86_400,
  };
}

/** Apply Access-Control-* headers for a single HTTP request (Nest `app.use`). */
export function applyCorsHeaders(
  req: {
    method?: string;
    headers: { origin?: string; cookie?: string; [key: string]: unknown };
  },
  res: {
    setHeader: (name: string, value: string) => void;
    status?: (code: number) => { end: () => void };
    end?: () => void;
  },
  env: CorsEnv,
): 'next' | 'preflight' | 'deny' {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const cookie = typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
  const decision = decideCors(origin, cookie, env);
  if (!decision.allow) {
    if (req.method === 'OPTIONS') return 'deny';
    return 'next';
  }
  if (decision.origin) {
    res.setHeader('Access-Control-Allow-Origin', decision.origin);
    res.setHeader('Vary', 'Origin');
  }
  if (decision.credentials) {
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  const headers = decision.publicApi ? CORS_PUBLIC_API_HEADERS : CORS_TRUSTED_HEADERS;
  res.setHeader('Access-Control-Allow-Headers', headers.join(', '));
  res.setHeader('Access-Control-Allow-Methods', CORS_METHODS.join(', '));
  res.setHeader('Access-Control-Expose-Headers', CORS_EXPOSED_HEADERS.join(', '));
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') return 'preflight';
  return 'next';
}

/** Browser-exposed env for apps/web (NEXT_PUBLIC_*). Secrets never belong here. */
export const publicEnvSchema = z.object({
  NEXT_PUBLIC_API_URL: z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_WS_URL: z.string().url().default('http://localhost:3001'),
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:5173'),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export function loadPublicEnv(
  source: Record<string, string | undefined> = {},
): PublicEnv {
  const fromProcess =
    typeof process !== 'undefined'
      ? {
          NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
          NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL,
          NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
        }
      : {};

  return publicEnvSchema.parse({
    NEXT_PUBLIC_API_URL: source.NEXT_PUBLIC_API_URL ?? fromProcess.NEXT_PUBLIC_API_URL,
    NEXT_PUBLIC_WS_URL: source.NEXT_PUBLIC_WS_URL ?? fromProcess.NEXT_PUBLIC_WS_URL,
    NEXT_PUBLIC_APP_URL: source.NEXT_PUBLIC_APP_URL ?? fromProcess.NEXT_PUBLIC_APP_URL,
  });
}
