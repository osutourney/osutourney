import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { applyCorsHeaders, loadEnv } from '@osutourney/config';
import { createLogger } from '@osutourney/observability';

type Bucket = { count: number; resetAt: number };

function clientIp(req: {
  ip?: string
  headers?: Record<string, string | string[] | undefined>
  socket?: { remoteAddress?: string }
}): string {
  const forwarded = req.headers?.['x-forwarded-for']
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded
  if (typeof raw === 'string' && raw.trim()) {
    return raw.split(',')[0]!.trim()
  }
  return req.ip || req.socket?.remoteAddress || 'unknown'
}

function headerValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | undefined {
  const raw = headers?.[name] ?? headers?.[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === 'string' ? raw : undefined;
}

function rateLimitIdentity(req: {
  path?: string
  ip?: string
  headers?: Record<string, string | string[] | undefined>
  cookies?: Record<string, unknown>
  socket?: { remoteAddress?: string }
}): { key: string; max: number } {
  const path = req.path || '/';
  if (path.startsWith('/auth/')) {
    return { key: `auth:${clientIp(req)}`, max: 30 };
  }

  const apiKeyHeader = headerValue(req.headers, 'x-api-key')?.trim();
  const authorization = headerValue(req.headers, 'authorization');
  const bearer = authorization?.startsWith('Bearer ')
    ? authorization.slice(7).trim()
    : undefined;

  if (apiKeyHeader?.startsWith('ot_') || bearer?.startsWith('ot_')) {
    const token = apiKeyHeader?.startsWith('ot_') ? apiKeyHeader : bearer!;
    const hash = createHash('sha256').update(token).digest('hex').slice(0, 32);
    return { key: `apikey:${hash}`, max: 60 };
  }

  const cookieAccess = typeof req.cookies?.auth_access_token === 'string'
    ? req.cookies.auth_access_token
    : undefined;
  const cookieHeader = headerValue(req.headers, 'cookie');
  const fromCookie = cookieAccess
    || (cookieHeader
      ? /(?:^|;\s*)auth_access_token=([^;]+)/.exec(cookieHeader)?.[1]
      : undefined);
  const jwtToken = (bearer && !bearer.startsWith('ot_') ? bearer : undefined) || fromCookie;
  if (jwtToken) {
    const hash = createHash('sha256').update(jwtToken).digest('hex').slice(0, 32);
    return { key: `jwt:${hash}`, max: 300 };
  }

  return { key: `anon:${clientIp(req)}`, max: 60 };
}

async function bootstrap() {
  const env = loadEnv();
  const logger = createLogger('api', env.LOG_LEVEL);
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    rawBody: true,
  });

  // Traefik / Swarm terminate TLS; without this every client shares the proxy IP.
  app.set('trust proxy', 1);

  app.use((
    req: {
      method?: string
      headers: { origin?: string; cookie?: string; [key: string]: unknown }
    },
    res: {
      setHeader: (name: string, value: string) => void
      status: (code: number) => { end: () => void; json: (body: unknown) => void }
    },
    next: () => void,
  ) => {
    const result = applyCorsHeaders(req, res, env);
    if (result === 'deny') {
      res.status(403).end();
      return;
    }
    if (result === 'preflight') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }));

  // Public asset CDN path (local disk). Prefer STORAGE_PUBLIC_BASE_URL=https://cdn…/uploads in prod.
  const storageRoot = resolve(env.STORAGE_ROOT);
  app.useStaticAssets(storageRoot, {
    prefix: '/uploads/',
    maxAge: '7d',
    index: false,
    fallthrough: true,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    },
  });
  logger.info('Serving uploads', { root: storageRoot, prefix: '/uploads/' });

  const buckets = new Map<string, Bucket>();
  const windowMs = 60_000;
  app.use((
    req: {
      path?: string
      ip?: string
      headers?: Record<string, string | string[] | undefined>
      cookies?: Record<string, unknown>
      socket?: { remoteAddress?: string }
    },
    res: { status: (code: number) => { json: (body: unknown) => void } },
    next: () => void,
  ) => {
    const path = req.path || '/';
    if (path === '/health' || path.startsWith('/webhooks/') || path.startsWith('/uploads/')) {
      next();
      return;
    }
    const { key, max } = rateLimitIdentity(req);
    const now = Date.now();
    const current = buckets.get(key);
    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    current.count += 1;
    if (current.count > max) {
      logger.warn('security.rate_limit', { key, path, max });
      res.status(429).json({ message: 'Too many requests' });
      return;
    }
    next();
  });

  await app.listen(env.API_PORT);
  logger.info('API listening', { port: env.API_PORT, region: env.REGION });
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
