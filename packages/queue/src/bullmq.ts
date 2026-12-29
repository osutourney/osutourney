import { Queue, Worker, type Job, type Processor } from 'bullmq';
import { createRedisConnection } from './connection.js';

export function createQueue(name: string, redisUrl: string) {
  return new Queue(name, {
    connection: createRedisConnection(redisUrl),
    defaultJobOptions: {
      removeOnComplete: 1000,
      removeOnFail: 5000,
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
    },
  });
}

/** Reuses one queue (and its Redis connection) per name; `createQueue` opens a new one on every call. */
export function createQueuePool(redisUrl: string) {
  const queues = new Map<string, Queue>();
  return {
    get(name: string): Queue {
      const queue = queues.get(name) ?? createQueue(name, redisUrl);
      queues.set(name, queue);
      return queue;
    },
    async close(): Promise<void> {
      await Promise.allSettled([...queues.values()].map((queue) => queue.close()));
      queues.clear();
    },
  };
}

export function createWorker<T = unknown>(
  name: string,
  redisUrl: string,
  processor: Processor<T>,
  /** At most `max` jobs every `duration` ms, across every process of this queue. */
  limiter?: { max: number; duration: number },
) {
  return new Worker<T>(name, processor, {
    connection: createRedisConnection(redisUrl),
    limiter,
  });
}

export type { Job };
