import { beforeEach, describe, expect, it, vi } from 'vitest';

const processed = new Set<string>();
vi.mock('@osutourney/database', () => ({
  wasEventProcessed: async (_db: unknown, id: string) => processed.has(id),
  markEventProcessed: async (_db: unknown, { event_id }: { event_id: string }) => {
    if (processed.has(event_id)) return false;
    processed.add(event_id);
    return true;
  },
}));

const { processedKey, withIdempotency } = await import('./idempotency.js');

function memoryRedis() {
  const keys = new Set<string>();
  return {
    keys,
    set: async (key: string) => (keys.has(key) ? null : (keys.add(key), 'OK')),
    del: async (key: string) => Number(keys.delete(key)),
  };
}

const call = (redis: ReturnType<typeof memoryRedis>, jobName: string, run: () => Promise<unknown>) =>
  withIdempotency(redis as never, {} as never, { event_id: 'e1', jobName, run });

describe('withIdempotency', () => {
  beforeEach(() => processed.clear());

  it('runs once per consumer, so an event can go through several queues', async () => {
    const redis = memoryRedis();
    const run = vi.fn(async () => 'done');
    expect(await call(redis, 'gateway', run)).toEqual({ skipped: false, result: 'done' });
    expect(await call(redis, 'gateway', run)).toEqual({ skipped: true });
    expect(await call(redis, 'dispatch', run)).toEqual({ skipped: false, result: 'done' });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('leaves a failed event free to be tried again', async () => {
    const redis = memoryRedis();
    await expect(call(redis, 'q', async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(redis.keys.size).toBe(0);
    expect(await call(redis, 'q', async () => 1)).toEqual({ skipped: false, result: 1 });
  });

  it('asks for a retry while another process holds the event', async () => {
    const redis = memoryRedis();
    redis.keys.add('idempotency:q:e1');
    await expect(call(redis, 'q', async () => 1)).rejects.toThrow('event_in_progress');
    expect(processed.size).toBe(0);
  });

  it('keeps the stored key within the column', () => {
    expect(processedKey('q', 'e')).toBe('q:e');
    expect(processedKey('q', 'e'.repeat(200))).toHaveLength(64);
  });
});
