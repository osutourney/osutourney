import { configureSecrets } from '@osutourney/domain-kit';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import {
  CORS_METHODS,
  CORS_TRUSTED_HEADERS,
  decideCors,
  loadWsEnv,
  type WsEnv,
} from '@osutourney/config';
import { createLogger, logUnhandledRejections } from '@osutourney/observability';
import { Redis } from 'ioredis';
import type { IncomingMessage } from 'node:http';
import type { ServerOptions } from 'socket.io';
import { AppModule } from './app.module.js';
import { authConfigFrom } from './auth-config.js';
import { configureAuth } from '@osutourney/identity';

type AllowRequestCallback = (err: string | null | undefined, success: boolean) => void;

class RedisIoAdapter extends IoAdapter {
  constructor(
    app: unknown,
    private readonly redisUrl: string,
    private readonly env: WsEnv,
  ) {
    super(app as never);
  }

  override createIOServer(port: number, options?: ServerOptions) {
    const server = super.createIOServer(port, {
      ...options,
      // Reflect Origin; reject untrusted origins that still send session cookies.
      cors: {
        origin: true,
        credentials: true,
        methods: [...CORS_METHODS],
        allowedHeaders: [...CORS_TRUSTED_HEADERS],
        ...(typeof options?.cors === 'object' && options.cors ? options.cors : {}),
      },
      allowRequest: (req: IncomingMessage, callback: AllowRequestCallback) => {
        const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
        const cookie = typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
        const decision = decideCors(origin, cookie, this.env);
        if (!decision.allow) {
          callback('CORS denied', false);
          return;
        }
        callback(null, true);
      },
    });
    const pub = new Redis(this.redisUrl);
    const sub = pub.duplicate();
    server.adapter(createAdapter(pub, sub));
    return server;
  }
}

async function bootstrap() {
  const env = loadWsEnv();
  configureSecrets({ key: env.TOKEN_ENCRYPTION_KEY, production: env.NODE_ENV === 'production' });
  configureAuth(authConfigFrom(env));
  const logger = createLogger('ws', env.LOG_LEVEL);
  logUnhandledRejections(logger);
  const app = await NestFactory.create(AppModule, { logger: false });
  app.useWebSocketAdapter(new RedisIoAdapter(app, env.REDIS_URL, env));
  await app.listen(env.WS_PORT);
  logger.info('WS listening', { port: env.WS_PORT, region: env.REGION });
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
