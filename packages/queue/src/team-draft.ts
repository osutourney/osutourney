import type { Queue } from 'bullmq';

/** Late clicks sent before the end still count: the turn closes a moment after. */
const TURN_GRACE_MS = 500;

/** Queues the end of a draft turn. The same turn is only queued once. */
export function createTurnScheduler(queue: Queue) {
  return async (draft_id: number, endsAt: Date): Promise<void> => {
    await queue.add(queue.name, { draft_id }, {
      jobId: `team-draft-${draft_id}-${endsAt.getTime()}`,
      delay: Math.max(0, endsAt.getTime() - Date.now()) + TURN_GRACE_MS,
    });
  };
}
