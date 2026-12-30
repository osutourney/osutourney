import { configureSecrets } from '@osutourney/domain-kit';
import 'reflect-metadata';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { authConfigFrom } from './auth-config.js';
import { configureAuth } from '@osutourney/identity';
import { applyCorsHeaders, loadApiEnv } from '@osutourney/config';
import { createLogger, logUnhandledRejections } from '@osutourney/observability';
import { createRedisConnection } from '@osutourney/queue';
import { runWithAuditContext } from '@osutourney/audit';
import { configureRealtime } from '@osutourney/realtime';
import { createRateLimitMiddleware } from './rate-limit.js';

async function bootstrap() {
  const env = loadApiEnv();
  configureSecrets({ key: env.TOKEN_ENCRYPTION_KEY, production: env.NODE_ENV === 'production' });
  const logger = createLogger('api', env.LOG_LEVEL);
  logUnhandledRejections(logger);
  configureRealtime(env.REDIS_URL);
  configureAuth(authConfigFrom(env));
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    rawBody: true,
  });

  // Nginx Proxy Manager terminates TLS; without this every client shares the proxy IP.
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

  // Development: uploads live on disk. With Blobgate the `cdn` service answers for them.
  if (env.STORAGE_DRIVER === 'local') {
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
  }

  // Shared across replicas. No offline queue and one retry: when Redis is down the limiter
  // fails fast and open instead of holding requests.
  const rateLimitRedis = createRedisConnection(env.REDIS_URL, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 2_000,
    commandTimeout: 500,
  });
  // ioredis emits on every failed reconnect; the middleware already logs redis_down (throttled).
  rateLimitRedis.on('error', (error: Error) => logger.debug('security.rate_limit.redis_error', { error: error.message }));
  // Audit entries name the signed-in user and the edition the guard resolved.
  app.use((req: { userId?: string; auditEditionId?: number }, _res: unknown, next: () => void) => {
    runWithAuditContext({ actorId: () => req.userId, editionId: () => req.auditEditionId }, next);
  });
  app.use(createRateLimitMiddleware(rateLimitRedis, logger, Date.now, env.WEB_API_TOKEN));

  await app.listen(env.API_PORT);
  logger.info('API listening', { port: env.API_PORT, region: env.REGION });
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
