import { QUEUE_NAMES, healthJobPayloadSchema, type HealthJobPayload } from '@osutourney/contracts';
import { createWorker, withIdempotency } from '@osutourney/queue';
import type { WorkerContext } from '../context.js';

/** Proves the queue round trip. */
export async function startHealth(context: WorkerContext) {
  const { env, logger, ledger, redis, tracked, watch } = context;
  const worker = createWorker<HealthJobPayload>(
    QUEUE_NAMES.health,
    env.REDIS_URL,
    async (job) => {
      const parsed = healthJobPayloadSchema.safeParse(job.data);
      if (!parsed.success) {
        logger.warn('invalid health job payload', { jobId: job.id });
        return;
      }

      const outcome = await tracked(QUEUE_NAMES.health, job.id, parsed.data, () => withIdempotency(redis, ledger, {
        event_id: parsed.data.event_id,
        jobName: QUEUE_NAMES.health,
        region: env.REGION,
        run: async () => {
          logger.info('health job processed', {
            event_id: parsed.data.event_id,
            source: parsed.data.source,
          });
          return true;
        },
      }));

      if (outcome.skipped) {
        logger.info('health job skipped (duplicate)', {
          event_id: parsed.data.event_id,
        });
      }
    },
  );

  watch(worker, 'job failed');
}
