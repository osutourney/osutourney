import { QueueEvents, Queue } from 'bullmq';
import { createRedisConnection } from './connection.js';

/**
 * Asks a worker for a result and waits for it. A request nobody answers in time is dropped, so
 * the caller can go on without it. For small results: they stay in Redis for a moment.
 */
export function createRequester(name: string, redisUrl: string) {
  // Few events are kept: each one carries a whole result.
  const queue = new Queue(name, { connection: createRedisConnection(redisUrl), streams: { events: { maxLen: 10 } } });
  const events = new QueueEvents(name, { connection: createRedisConnection(redisUrl) });
  return async function request(data: unknown, timeoutMs: number): Promise<unknown> {
    const job = await queue.add(name, data, { attempts: 1, removeOnComplete: { age: 60, count: 5 }, removeOnFail: true });
    try {
      return await job.waitUntilFinished(events, timeoutMs);
    } catch (error) {
      // Already taken or gone: there is nothing left to cancel.
      await job.remove().catch(() => undefined);
      throw error;
    }
  };
}
