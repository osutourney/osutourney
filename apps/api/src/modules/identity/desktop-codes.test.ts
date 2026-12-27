import { describe, expect, it } from 'vitest';
import type { RedisConnection } from '@osutourney/queue';
import { createDesktopCodeStore } from './desktop-codes.js';

function fakeRedis() {
  const data = new Map<string, string>();
  const redis = {
    set: async (key: string, value: string) => void data.set(key, value),
    getdel: async (key: string) => {
      const value = data.get(key) ?? null;
      data.delete(key);
      return value;
    },
  };
  return redis as unknown as RedisConnection;
}

describe('desktop code store', () => {
  it('redeems a code exactly once', async () => {
    const store = createDesktopCodeStore(fakeRedis());
    const code = await store.issue(42);
    expect(await store.consume(code)).toBe(42);
    expect(await store.consume(code)).toBeNull();
  });

  it('rejects unknown codes', async () => {
    expect(await createDesktopCodeStore(fakeRedis()).consume('nope')).toBeNull();
  });
});
