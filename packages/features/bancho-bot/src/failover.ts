import { randomUUID } from 'node:crypto';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { type BanchoLobbyCommand } from '@osutourney/contracts/competition';
import type { Queue } from 'bullmq';
import type { BanchoAffinityStore } from './affinity.js';
import { reclaimStaleLobby } from './affinity.js';

export type FailoverReclaimResult = {
  lobbyId: number;
  previousOwner: string | null;
  event_id: string;
};

/**
 * Clear sticky owner and enqueue `failover_resume` onto dispatch so a live worker reclaims.
 * Reclaim ≠ new MP: host JOINs existing `#mp_*` and restores FSM snapshot when present.
 */
export async function reclaimLobbyToDispatch(
  affinity: BanchoAffinityStore,
  dispatchQueue: Queue,
  lobbyId: number,
  reason: 'auto' | 'manual' = 'auto',
): Promise<FailoverReclaimResult> {
  const { previousOwner } = await reclaimStaleLobby(affinity, lobbyId);
  const event_id = randomUUID();
  const job: BanchoLobbyCommand = {
    event_id,
    type: 'failover_resume',
    lobby_id: lobbyId,
    payload: { reason, previous_owner: previousOwner },
  };
  // The IRC lease of a dead worker may outlive its heartbeat: keep trying for a while.
  await dispatchQueue.add(QUEUE_NAMES.banchoLobbyDispatch, job, {
    jobId: event_id, attempts: 12, backoff: { type: 'fixed', delay: 5_000 },
  });
  return { lobbyId, previousOwner, event_id };
}

/** Sweep dead worker affinities → dispatch reclaim. */
export async function sweepDeadWorkerAffinities(
  affinity: BanchoAffinityStore,
  dispatchQueue: Queue,
): Promise<FailoverReclaimResult[]> {
  const stale = await affinity.listStaleAffinities();
  const results: FailoverReclaimResult[] = [];
  for (const row of stale) {
    results.push(await reclaimLobbyToDispatch(affinity, dispatchQueue, row.lobbyId, 'auto'));
  }
  return results;
}
