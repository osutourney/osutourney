import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import { createBanchoAffinityStore } from './affinity.js';

/** Production's ACL user may not run `KEYS`; `SCAN` here returns one key per page, each one twice. */
function restrictedRedis(entries: Record<string, string>) {
  const strings = new Map(Object.entries(entries));
  const sets = new Map<string, Set<string>>();
  const set = (key: string) => sets.get(key) ?? sets.set(key, new Set()).get(key)!;
  const redis = {
    async keys() {
      throw new Error("NOPERM this user has no permissions to run the 'keys' command");
    },
    async scan(cursor: string, _match: 'MATCH', pattern: string) {
      const found = [...strings.keys()].filter((key) => key.startsWith(pattern.replace(/\*$/, '')));
      const index = Number(cursor);
      const next = index + 1 < found.length ? String(index + 1) : '0';
      const page = found.slice(index, index + 1);
      return [next, [...page, ...page]];
    },
    async get(key: string) { return strings.get(key) ?? null; },
    async mget(keys: string[]) { return keys.map((key) => strings.get(key) ?? null); },
    async set(key: string, value: string) { strings.set(key, value); return 'OK'; },
    async exists(key: string) { return strings.has(key) ? 1 : 0; },
    async del(key: string) { return strings.delete(key) ? 1 : 0; },
    async expire() { return 1; },
    async sadd(key: string, member: string | number) { set(key).add(String(member)); },
    async srem(key: string, ...members: Array<string | number>) {
      for (const member of members) set(key).delete(String(member));
    },
    async smembers(key: string) { return [...set(key)]; },
  };
  return redis as unknown as Redis;
}

describe('bancho affinity on a restricted Redis user', () => {
  it('lists each lobby of a dead worker once', async () => {
    const store = createBanchoAffinityStore(restrictedRedis({
      'bancho:affinity:1': 'dead',
      'bancho:affinity:2': 'alive',
      'bancho:affinity:3': 'dead',
      'bancho:worker:alive:beat': '1',
    }));

    expect(await store.listStaleAffinities()).toEqual([
      { lobbyId: 1, deadWorkerId: 'dead' },
      { lobbyId: 3, deadWorkerId: 'dead' },
    ]);
  });

  it('assigns a lobby to the least loaded worker', async () => {
    const store = createBanchoAffinityStore(restrictedRedis({
      'bancho:affinity:1': 'a',
      'bancho:affinity:2': 'a',
      'bancho:affinity:3': 'b',
    }));
    await store.registerWorker('a');
    await store.registerWorker('b');

    const { workerId } = await store.assignLobby({ lobbyId: 4, accountId: 'acc', maxConcurrent: 4 });

    expect(workerId).toBe('b');
  });

  it('works when there are no affinities', async () => {
    const store = createBanchoAffinityStore(restrictedRedis({}));

    expect(await store.listStaleAffinities()).toEqual([]);
  });
});
