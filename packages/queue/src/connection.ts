import { Redis, type RedisOptions } from 'ioredis';

/** BullMQ-friendly connection (`maxRetriesPerRequest: null`); `options` override it. */
export function createRedisConnection(redisUrl: string, options: RedisOptions = {}) {
  return new Redis(redisUrl, { maxRetriesPerRequest: null, ...options });
}

export type RedisConnection = Redis;
