import {
  markEventProcessed,
  wasEventProcessed,
  type Database,
} from '@osutourney/database';
import type { Redis } from 'ioredis';

export type IdempotentJobData = {
  event_id: string;
  [key: string]: unknown;
};

/**
 * Acquire a short Redis lock; combine with Postgres processed_events for durability.
 * Releases the lock in `finally` so failures do not block peers for the full TTL.
 */
export async function withIdempotency<T>(
  redis: Redis,
  db: Database,
  input: {
    event_id: string;
    jobName: string;
    region?: string;
    lockTtlMs?: number;
    run: () => Promise<T>;
  },
): Promise<{ skipped: boolean; result?: T }> {
  if (!input.event_id) {
    throw new Error('event_id is required');
  }

  if (await wasEventProcessed(db, input.event_id)) {
    return { skipped: true };
  }

  const lockKey = `idempotency:${input.jobName}:${input.event_id}`;
  const locked = await redis.set(lockKey, '1', 'PX', input.lockTtlMs ?? 60_000, 'NX');
  if (locked !== 'OK') {
    return { skipped: true };
  }

  try {
    if (await wasEventProcessed(db, input.event_id)) {
      return { skipped: true };
    }

    const result = await input.run();
    const inserted = await markEventProcessed(db, {
      event_id: input.event_id,
      jobName: input.jobName,
      region: input.region,
    });

    if (!inserted) {
      return { skipped: true };
    }

    return { skipped: false, result };
  } finally {
    await redis.del(lockKey);
  }
}
