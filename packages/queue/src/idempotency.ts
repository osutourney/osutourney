import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';

export type IdempotentJobData = {
  event_id: string;
  [key: string]: unknown;
};

/** Where handled events are remembered beyond the Redis lock. The app brings the store. */
export interface ProcessedLedger {
  wasProcessed(key: string): Promise<boolean>;
  /** False when somebody else marked it first. */
  markProcessed(input: { event_id: string; jobName: string; region?: string }): Promise<boolean>;
}

/** `processed_events.event_id` is a varchar(128). */
const MAX_KEY_LENGTH = 128;

/** One mark per consumer: the same event may go through several queues in a row. */
export function processedKey(jobName: string, event_id: string): string {
  const key = `${jobName}:${event_id}`;
  return key.length <= MAX_KEY_LENGTH ? key : createHash('sha256').update(key).digest('hex');
}

/**
 * Acquire a short Redis lock; combine with the ledger for durability.
 * Releases the lock in `finally` so failures do not block peers for the full TTL.
 * A held lock throws, so the queue retries: its owner may have died halfway.
 */
export async function withIdempotency<T>(
  redis: Redis,
  ledger: ProcessedLedger,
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

  const key = processedKey(input.jobName, input.event_id);
  if (await ledger.wasProcessed(key)) {
    return { skipped: true };
  }

  const lockKey = `idempotency:${input.jobName}:${input.event_id}`;
  const locked = await redis.set(lockKey, '1', 'PX', input.lockTtlMs ?? 60_000, 'NX');
  if (locked !== 'OK') {
    throw new Error('event_in_progress');
  }

  try {
    if (await ledger.wasProcessed(key)) {
      return { skipped: true };
    }

    const result = await input.run();
    const inserted = await ledger.markProcessed({
      event_id: key,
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
