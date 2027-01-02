import { banchoLobbyQueueName } from '@osutourney/contracts';
import type { Redis } from 'ioredis';

const AFFINITY_TTL_SEC = 60 * 60 * 6;
const WORKER_TTL_SEC = 45;
const IRC_ACCOUNT_TTL_SEC = 45;

export type StaleAffinity = {
  lobbyId: number;
  deadWorkerId: string;
};

export type BanchoAffinityStore = {
  registerWorker(workerId: string): Promise<void>;
  heartbeatWorker(workerId: string): Promise<void>;
  /** The worker is leaving: nothing new is routed to it. */
  unregisterWorker(workerId: string): Promise<void>;
  listWorkers(): Promise<string[]>;
  getAffinity(lobbyId: number): Promise<string | null>;
  /** Live worker that already referees the lobby or, failing that, owns the IRC session of its account. */
  findWorker(lobbyId: number, accountKey?: string): Promise<string | null>;
  assignLobby(input: {
    lobbyId: number;
    accountId: string;
    maxConcurrent: number;
    preferredWorkerId?: string;
    /** Route to the worker that owns this edition's IRC session. */
    accountKey?: string;
  }): Promise<{ workerId: string; queueName: string }>;
  releaseLobby(lobbyId: number, accountId: string, mpId?: string): Promise<void>;
  /** Drop sticky owner without releasing account capacity / mp binding (failover reclaim). */
  clearAffinity(lobbyId: number): Promise<void>;
  bindMp(mpId: string, lobbyId: number): Promise<void>;
  lobbyIdForMp(mpId: string): Promise<number | null>;
  lobbyIdForChannel(channel: string): Promise<number | null>;
  activeLobbyCount(accountId: string): Promise<number>;
  /** One IRC session per account: lease claimed by exactly one live worker. */
  claimIrcAccount(accountKey: string, workerId: string): Promise<boolean>;
  heartbeatIrcAccount(accountKey: string, workerId: string): Promise<boolean>;
  getIrcAccountOwner(accountKey: string): Promise<string | null>;
  releaseIrcAccount(accountKey: string, workerId: string): Promise<void>;
  /** Affinities whose owner heartbeat has expired. */
  listStaleAffinities(): Promise<StaleAffinity[]>;
};

function affinityKey(lobbyId: number) {
  return `bancho:affinity:${lobbyId}`;
}
function accountLobbiesKey(accountId: string) {
  return `bancho:account:${accountId}:lobbies`;
}
function workersKey() {
  return 'bancho:workers';
}
function workerBeatKey(workerId: string) {
  return `bancho:worker:${workerId}:beat`;
}
function ircAccountKey(accountKey: string) {
  return `bancho:irc:account:${accountKey}`;
}
function mpKey(mpId: string) {
  return `bancho:mp:${mpId}`;
}

export function createBanchoAffinityStore(redis: Redis): BanchoAffinityStore {
  async function listWorkers() {
    const ids = await redis.smembers(workersKey());
    const live: string[] = [];
    for (const id of ids) {
      const ok = await redis.exists(workerBeatKey(id));
      if (ok) live.push(id);
      else await redis.srem(workersKey(), id);
    }
    return live.sort();
  }

  /** `SCAN`, never `KEYS`: it blocks Redis and restricted ACL users may not run it. */
  async function affinityKeys(): Promise<string[]> {
    const found = new Set<string>();
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', 'bancho:affinity:*', 'COUNT', 500);
      for (const key of keys) found.add(key);
      cursor = next;
    } while (cursor !== '0');
    return [...found];
  }

  /** Lobbies of the account that still have an owner; the ones a crash left behind are dropped. */
  async function activeLobbies(accountId: string): Promise<string[]> {
    const ids = await redis.smembers(accountLobbiesKey(accountId));
    if (!ids.length) return [];
    const owners = await redis.mget(ids.map((id) => affinityKey(Number(id))));
    const gone = ids.filter((_, index) => !owners[index]);
    if (gone.length) await redis.srem(accountLobbiesKey(accountId), ...gone);
    return ids.filter((_, index) => owners[index]);
  }

  async function liveOwner(key: string): Promise<string | null> {
    const owner = await redis.get(key);
    return owner && await redis.exists(workerBeatKey(owner)) ? owner : null;
  }

  return {
    async registerWorker(workerId) {
      await redis.sadd(workersKey(), workerId);
      await redis.set(workerBeatKey(workerId), '1', 'EX', WORKER_TTL_SEC);
    },

    async heartbeatWorker(workerId) {
      await redis.set(workerBeatKey(workerId), '1', 'EX', WORKER_TTL_SEC);
      await redis.sadd(workersKey(), workerId);
    },

    async unregisterWorker(workerId) {
      await redis.srem(workersKey(), workerId);
      await redis.del(workerBeatKey(workerId));
    },

    async findWorker(lobbyId, accountKey) {
      return await liveOwner(affinityKey(lobbyId))
        ?? (accountKey ? await liveOwner(ircAccountKey(accountKey)) : null);
    },

    listWorkers,

    async getAffinity(lobbyId) {
      return redis.get(affinityKey(lobbyId));
    },

    async assignLobby(input) {
      const existing = await redis.get(affinityKey(input.lobbyId));
      if (existing) {
        const alive = await redis.exists(workerBeatKey(existing));
        if (alive) {
          await redis.expire(affinityKey(input.lobbyId), AFFINITY_TTL_SEC);
          return { workerId: existing, queueName: banchoLobbyQueueName(existing) };
        }
        await redis.del(affinityKey(input.lobbyId));
      }

      const others = (await activeLobbies(input.accountId)).filter((id) => id !== String(input.lobbyId));
      if (others.length >= input.maxConcurrent) {
        throw new Error('bancho_capacity_exceeded');
      }

      const workers = await listWorkers();
      if (workers.length === 0 && !input.preferredWorkerId) {
        throw new Error('bancho_no_workers');
      }

      const accountOwner = input.accountKey
        ? await redis.get(ircAccountKey(input.accountKey))
        : null;
      let workerId = accountOwner && workers.includes(accountOwner)
        ? accountOwner
        : input.preferredWorkerId;
      if (!workerId) {
        const keys = await affinityKeys();
        const owners = keys.length ? await redis.mget(keys) : [];
        const load = (id: string) => owners.filter((owner) => owner === id).length;
        workerId = workers.reduce((best, id) => (load(id) < load(best) ? id : best));
      }

      await redis.set(affinityKey(input.lobbyId), workerId, 'EX', AFFINITY_TTL_SEC);
      await redis.sadd(accountLobbiesKey(input.accountId), input.lobbyId);
      return { workerId, queueName: banchoLobbyQueueName(workerId) };
    },

    async releaseLobby(lobbyId, accountId, mpId) {
      await redis.del(affinityKey(lobbyId));
      await redis.srem(accountLobbiesKey(accountId), lobbyId);
      if (mpId) await redis.del(mpKey(mpId.replace(/^#mp_/, '')));
    },

    async clearAffinity(lobbyId) {
      await redis.del(affinityKey(lobbyId));
    },

    async bindMp(mpId, lobbyId) {
      const id = mpId.replace(/^#mp_/, '');
      await redis.set(mpKey(id), String(lobbyId), 'EX', AFFINITY_TTL_SEC);
      const owner = await redis.get(affinityKey(lobbyId));
      if (owner) await redis.expire(affinityKey(lobbyId), AFFINITY_TTL_SEC);
    },

    async lobbyIdForMp(mpId) {
      const raw = await redis.get(mpKey(mpId.replace(/^#mp_/, '')));
      const id = raw != null ? Number(raw) : NaN;
      return Number.isFinite(id) && id > 0 ? id : null;
    },

    async lobbyIdForChannel(channel) {
      const mp = channel.replace(/^#mp_/, '').replace(/^#/, '');
      const raw = await redis.get(mpKey(mp));
      const id = raw != null ? Number(raw) : NaN;
      return Number.isFinite(id) && id > 0 ? id : null;
    },

    async activeLobbyCount(accountId) {
      return (await activeLobbies(accountId)).length;
    },

    async claimIrcAccount(accountKey, workerId) {
      const claimed = await redis.set(ircAccountKey(accountKey), workerId, 'EX', IRC_ACCOUNT_TTL_SEC, 'NX');
      return claimed === 'OK';
    },

    async heartbeatIrcAccount(accountKey, workerId) {
      const ok = await redis.eval(
        "if redis.call('get', KEYS[1]) == ARGV[1] then redis.call('expire', KEYS[1], ARGV[2]); return 1 end return 0",
        1,
        ircAccountKey(accountKey),
        workerId,
        String(IRC_ACCOUNT_TTL_SEC),
      );
      return Number(ok) === 1;
    },

    async getIrcAccountOwner(accountKey) {
      return redis.get(ircAccountKey(accountKey));
    },

    async releaseIrcAccount(accountKey, workerId) {
      await redis.eval(
        "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0",
        1,
        ircAccountKey(accountKey),
        workerId,
      );
    },

    async listStaleAffinities() {
      const keys = await affinityKeys();
      const stale: StaleAffinity[] = [];
      for (const key of keys) {
        const idRaw = key.replace(/^bancho:affinity:/, '');
        const lobbyId = Number(idRaw);
        if (!Number.isFinite(lobbyId) || lobbyId <= 0) continue;
        const owner = await redis.get(key);
        if (!owner) continue;
        const alive = await redis.exists(workerBeatKey(owner));
        if (!alive) stale.push({ lobbyId, deadWorkerId: owner });
      }
      return stale;
    },
  };
}

/** In-memory store for unit tests */
export function createMemoryBanchoAffinityStore(): BanchoAffinityStore & {
  state: {
    workers: Set<string>;
    affinity: Map<number, string>;
    accountLobbies: Map<string, Set<number>>;
    mp: Map<string, number>;
    ircAccountOwners: Map<string, string>;
  };
  /** Test helper: simulate worker heartbeat expiry. */
  killWorker(workerId: string): void;
} {
  const state = {
    workers: new Set<string>(),
    affinity: new Map<number, string>(),
    accountLobbies: new Map<string, Set<number>>(),
    mp: new Map<string, number>(),
    ircAccountOwners: new Map<string, string>(),
  };

  return {
    state,
    killWorker(workerId) { state.workers.delete(workerId); },
    async registerWorker(workerId) { state.workers.add(workerId); },
    async heartbeatWorker(workerId) { state.workers.add(workerId); },
    async unregisterWorker(workerId) { state.workers.delete(workerId); },
    async listWorkers() { return [...state.workers].sort(); },
    async getAffinity(lobbyId) { return state.affinity.get(lobbyId) ?? null; },
    async findWorker(lobbyId, accountKey) {
      const live = (id?: string) => (id && state.workers.has(id) ? id : null);
      return live(state.affinity.get(lobbyId)) ?? live(accountKey ? state.ircAccountOwners.get(accountKey) : undefined);
    },
    async assignLobby(input) {
      const existing = state.affinity.get(input.lobbyId);
      if (existing && state.workers.has(existing)) {
        return { workerId: existing, queueName: banchoLobbyQueueName(existing) };
      }
      if (existing && !state.workers.has(existing)) {
        state.affinity.delete(input.lobbyId);
      }
      const set = state.accountLobbies.get(input.accountId) ?? new Set();
      const others = [...set].filter((id) => id !== input.lobbyId && state.affinity.has(id));
      if (others.length >= input.maxConcurrent) throw new Error('bancho_capacity_exceeded');
      const workers = [...state.workers];
      if (workers.length === 0 && !input.preferredWorkerId) throw new Error('bancho_no_workers');
      const accountOwner = input.accountKey ? state.ircAccountOwners.get(input.accountKey) : undefined;
      const workerId = accountOwner && (state.workers.has(accountOwner) || input.preferredWorkerId === accountOwner)
        ? accountOwner
        : input.preferredWorkerId ?? workers[0]!;
      state.affinity.set(input.lobbyId, workerId);
      set.add(input.lobbyId);
      state.accountLobbies.set(input.accountId, set);
      return { workerId, queueName: banchoLobbyQueueName(workerId) };
    },
    async releaseLobby(lobbyId, accountId, mpId) {
      state.affinity.delete(lobbyId);
      state.accountLobbies.get(accountId)?.delete(lobbyId);
      if (mpId) state.mp.delete(mpId.replace(/^#mp_/, ''));
    },
    async clearAffinity(lobbyId) {
      state.affinity.delete(lobbyId);
    },
    async bindMp(mpId, lobbyId) {
      state.mp.set(mpId.replace(/^#mp_/, ''), lobbyId);
    },
    async lobbyIdForMp(mpId) {
      return state.mp.get(mpId.replace(/^#mp_/, '')) ?? null;
    },
    async lobbyIdForChannel(channel) {
      return state.mp.get(channel.replace(/^#mp_/, '').replace(/^#/, '')) ?? null;
    },
    async activeLobbyCount(accountId) {
      return state.accountLobbies.get(accountId)?.size ?? 0;
    },
    async claimIrcAccount(accountKey, workerId) {
      if (state.ircAccountOwners.has(accountKey)) return false;
      state.ircAccountOwners.set(accountKey, workerId);
      return true;
    },
    async heartbeatIrcAccount(accountKey, workerId) {
      if (state.ircAccountOwners.get(accountKey) !== workerId) return false;
      return true;
    },
    async getIrcAccountOwner(accountKey) {
      return state.ircAccountOwners.get(accountKey) ?? null;
    },
    async releaseIrcAccount(accountKey, workerId) {
      if (state.ircAccountOwners.get(accountKey) === workerId) state.ircAccountOwners.delete(accountKey);
    },
    async listStaleAffinities() {
      const stale: StaleAffinity[] = [];
      for (const [lobbyId, owner] of state.affinity) {
        if (!state.workers.has(owner)) stale.push({ lobbyId, deadWorkerId: owner });
      }
      return stale;
    },
  };
}

/** Clear stale affinity and prepare for re-dispatch (shared by auto sweeper + manual API). */
export async function reclaimStaleLobby(
  affinity: BanchoAffinityStore,
  lobbyId: number,
): Promise<{ lobbyId: number; previousOwner: string | null }> {
  const previousOwner = await affinity.getAffinity(lobbyId);
  await affinity.clearAffinity(lobbyId);
  return { lobbyId, previousOwner };
}
