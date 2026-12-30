import { competitionSources } from '@osutourney/wiring';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { competitionImportJobSchema, type CompetitionImportJob } from '@osutourney/contracts/competition';
import { createAuditWriter } from '@osutourney/audit';
import { createOsuMatchFetcher, createCompetitionRepository, importOsuScores } from '@osutourney/competition';
import { createWorker, withIdempotency } from '@osutourney/queue';
import type { WorkerContext } from '../context.js';

/** Imports the scores of an osu! lobby. */
export async function startCompetition(context: WorkerContext) {
  const { env, logger, dbRead, dbWrite, ledger, redis, tracked, watch } = context;
  const competitionWorker = createWorker<CompetitionImportJob>(
    QUEUE_NAMES.competitionImportOsuScores,
    env.REDIS_URL,
    async (job) => {
      const parsed = competitionImportJobSchema.safeParse(job.data);
      if (!parsed.success) {
        logger.warn('invalid competition import job payload', { jobId: job.id });
        return;
      }
      await tracked(QUEUE_NAMES.competitionImportOsuScores, job.id, parsed.data, () => withIdempotency(redis, ledger, {
        event_id: parsed.data.event_id,
        jobName: QUEUE_NAMES.competitionImportOsuScores,
        region: env.REGION,
        run: () => importOsuScores(
          createCompetitionRepository(dbRead, dbWrite, competitionSources),
          createAuditWriter(dbWrite),
          parsed.data.lobby_id,
          parsed.data.payload,
          undefined,
          createOsuMatchFetcher(env),
        ),
      }));
    },
  );
  watch(competitionWorker, 'competition import job failed');
}
