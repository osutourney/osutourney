import { describe, expect, it } from 'vitest';
import { createMemoryBanchoAffinityStore } from './affinity.js';
import { reclaimLobbyToDispatch, sweepDeadWorkerAffinities } from './failover.js';
import { enqueueRefereeDispatch } from './queueing.js';
import type { Queue } from 'bullmq';

describe('bancho affinity', () => {
  it('assigns worker and enforces capacity', async () => {
    const store = createMemoryBanchoAffinityStore();
    await store.registerWorker('w1');
    const a = await store.assignLobby({
      lobbyId: '11111111-1111-1111-1111-111111111111',
      accountId: 'default',
      maxConcurrent: 2,
    });
    expect(a.workerId).toBe('w1');
    await store.assignLobby({
      lobbyId: '22222222-2222-2222-2222-222222222222',
      accountId: 'default',
      maxConcurrent: 2,
    });
    await expect(store.assignLobby({
      lobbyId: '33333333-3333-3333-3333-333333333333',
      accountId: 'default',
      maxConcurrent: 2,
    })).rejects.toThrow('bancho_capacity_exceeded');
  });

  it('takes a lobby back at full capacity, and forgets the ones a crash left behind', async () => {
    const store = createMemoryBanchoAffinityStore();
    await store.registerWorker('w1');
    const assign = (lobbyId: number) => store.assignLobby({ lobbyId, accountId: 'default', maxConcurrent: 1 });
    await assign(1);
    store.killWorker('w1');
    await store.registerWorker('w2');
    await store.clearAffinity(1);
    expect((await assign(1)).workerId).toBe('w2');
    await expect(assign(2)).rejects.toThrow('bancho_capacity_exceeded');
    await store.clearAffinity(1);
    expect((await assign(2)).workerId).toBe('w2');
  });

  it('sends referee actions only to a lobby with a live referee', async () => {
    const store = createMemoryBanchoAffinityStore();
    await store.registerWorker('w1');
    const jobs: Array<{ name: string; data: unknown }> = [];
    const queue = () => ({ add: async (name: string, data: unknown) => { jobs.push({ name, data }); } }) as unknown as Queue;
    expect(await enqueueRefereeDispatch(queue, store, 5, { type: 'start' })).toEqual({ workerId: null });
    expect(await store.activeLobbyCount('default')).toBe(0);
    await store.assignLobby({ lobbyId: 5, accountId: 'default', maxConcurrent: 1 });
    expect(await enqueueRefereeDispatch(queue, store, 5, { type: 'start' })).toEqual({ workerId: 'w1' });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ data: { type: 'referee_dispatch', lobby_id: 5 } });
  });

  it('claims one IRC account per worker and routes lobbies to its owner', async () => {
    const store = createMemoryBanchoAffinityStore();
    await store.registerWorker('w1');
    await store.registerWorker('w2');
    expect(await store.claimIrcAccount('edition:7', 'w1')).toBe(true);
    expect(await store.claimIrcAccount('edition:7', 'w2')).toBe(false);
    expect(await store.getIrcAccountOwner('edition:7')).toBe('w1');
    const assigned = await store.assignLobby({
      lobbyId: 42,
      accountId: 'default',
      maxConcurrent: 4,
      accountKey: 'edition:7',
    });
    expect(assigned.workerId).toBe('w1');
    expect(await store.heartbeatIrcAccount('edition:7', 'w1')).toBe(true);
    expect(await store.heartbeatIrcAccount('edition:7', 'w2')).toBe(false);
    await store.releaseIrcAccount('edition:7', 'w1');
    expect(await store.getIrcAccountOwner('edition:7')).toBeNull();
  });

  it('binds mp id to lobby', async () => {
    const store = createMemoryBanchoAffinityStore();
    await store.bindMp('1001', 'lobby-a');
    expect(await store.lobbyIdForChannel('#mp_1001')).toBe('lobby-a');
  });

  it('lists stale affinities and reclaim clears owner', async () => {
    const store = createMemoryBanchoAffinityStore();
    await store.registerWorker('w1');
    const lobbyId = '11111111-1111-1111-1111-111111111111';
    await store.assignLobby({ lobbyId, accountId: 'default', maxConcurrent: 4 });
    store.killWorker('w1');
    const stale = await store.listStaleAffinities();
    expect(stale).toEqual([{ lobbyId, deadWorkerId: 'w1' }]);

    const jobs: unknown[] = [];
    const queue = {
      add: async (_name: string, data: unknown) => {
        jobs.push(data);
        return {};
      },
    } as unknown as Queue;
    const reclaimed = await sweepDeadWorkerAffinities(store, queue);
    expect(reclaimed).toHaveLength(1);
    expect(await store.getAffinity(lobbyId)).toBeNull();
    expect(jobs[0]).toMatchObject({ type: 'failover_resume', lobby_id: lobbyId });
  });

  it('manual reclaim enqueues failover_resume', async () => {
    const store = createMemoryBanchoAffinityStore();
    await store.registerWorker('w1');
    const lobbyId = '22222222-2222-2222-2222-222222222222';
    await store.assignLobby({ lobbyId, accountId: 'default', maxConcurrent: 4 });
    const jobs: unknown[] = [];
    const queue = {
      add: async (_name: string, data: unknown) => {
        jobs.push(data);
        return {};
      },
    } as unknown as Queue;
    const result = await reclaimLobbyToDispatch(store, queue, lobbyId, 'manual');
    expect(result.previousOwner).toBe('w1');
    expect(jobs[0]).toMatchObject({ type: 'failover_resume', payload: { reason: 'manual' } });
  });
});
