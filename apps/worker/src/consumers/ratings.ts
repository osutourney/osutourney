import { rebuildRatings } from '@osutourney/ratings';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { ratingsJobSchema } from '@osutourney/contracts/features';
import { createQueue, createWorker } from '@osutourney/queue';
import type { WorkerContext } from '../context.js';

/** Rebuilds player ratings. */
export async function startRatings(context: WorkerContext) {
  const { env, dbRead, dbWrite, tracked, watch } = context;
  const ratingsWorker = createWorker(
    QUEUE_NAMES.ratingsRebuild,
    env.REDIS_URL,
    async (job) => {
      const parsed = ratingsJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid ratings job payload');
      return tracked(QUEUE_NAMES.ratingsRebuild, job.id, parsed.data, () => rebuildRatings({ dbRead, dbWrite }));
    },
  );
  watch(ratingsWorker, 'ratings rebuild failed');

  const ratingsQueue = createQueue(QUEUE_NAMES.ratingsRebuild, env.REDIS_URL);
  await ratingsQueue.add(QUEUE_NAMES.ratingsRebuild, { event_id: 'ratings-rebuild-scheduled' }, {
    jobId: 'ratings-rebuild-scheduled',
    repeat: { every: 15 * 60_000 },
  });
  context.closeLast(ratingsQueue);
}
