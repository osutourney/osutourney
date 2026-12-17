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

export function createWorker<T = unknown>(
  name: string,
  redisUrl: string,
  processor: Processor<T>,
) {
  return new Worker<T>(name, processor, {
    connection: createRedisConnection(redisUrl),
  });
}

export type { Job };
