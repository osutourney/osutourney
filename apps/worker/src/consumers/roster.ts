import { rosterSources } from '../roster-sources.js';
import { loadWorkerEnv } from '@osutourney/config';
import {
  QUEUE_NAMES,
  rosterAutoScreenJobSchema,
  rosterRefreshStatsJobSchema,
  type RosterAutoScreenJob,
  type RosterRefreshStatsJob,
} from '@osutourney/contracts';
import { teamDraftTurnJobSchema, type TeamDraftTurnJob } from '@osutourney/contracts/team-draft';
import { createAuditWriter } from '@osutourney/audit';
import type { jobRuns } from '@osutourney/database/jobs';
import { updateJobRun } from '@osutourney/jobs';
import { createQueue, createTurnScheduler, createWorker, withIdempotency } from '@osutourney/queue';
import { createOsuUserFetcher, RosterService, TeamDraftService, createRosterStore } from '@osutourney/roster';
import type { WorkerContext } from '../context.js';

/** Player stats, team draft turns and auto-screening. */
export async function startRoster(context: WorkerContext) {
  const { env, logger, dbRead, dbWrite, ledger, redis, watch } = context;
  const roster = new RosterService(createRosterStore({ dbRead, dbWrite }), createAuditWriter(dbWrite), rosterSources({ dbRead, dbWrite }), createOsuUserFetcher(loadWorkerEnv()));
  const refreshStatsWorker = createWorker<RosterRefreshStatsJob>(
    QUEUE_NAMES.rosterRefreshStats,
    env.REDIS_URL,
    async (job) => {
      const data = rosterRefreshStatsJobSchema.parse(job.data);
      const mark = (patch: Partial<typeof jobRuns.$inferInsert>) =>
        updateJobRun(dbWrite, data.job_run_id, { ...patch });
      await mark({ status: 'running', attempts: job.attemptsMade + 1, startedAt: new Date() });
      try {
        const outcome = await withIdempotency(redis, ledger, {
          event_id: data.event_id,
          jobName: QUEUE_NAMES.rosterRefreshStats,
          region: env.REGION,
          lockTtlMs: 60 * 60_000,
          run: () => roster.runRefreshStats(data.edition_id, { job_run_id: data.job_run_id }),
        });
        await mark({ status: 'completed', output: outcome.result ?? { skipped: true }, finishedAt: new Date() });
      } catch (error) {
        await mark({ status: 'failed', error: String(error), finishedAt: new Date() });
        throw error;
      }
    },
  );
  watch(refreshStatsWorker, 'player stats refresh failed');

  // The draft row says whether the turn is over, so running a job twice changes nothing.
  const draftTurnQueue = createQueue(QUEUE_NAMES.rosterDraftTurn, env.REDIS_URL);
  const drafts = new TeamDraftService(createRosterStore({ dbRead, dbWrite }), createAuditWriter(dbWrite), createTurnScheduler(draftTurnQueue), rosterSources({ dbRead, dbWrite }));
  const draftTurnWorker = createWorker<TeamDraftTurnJob>(
    QUEUE_NAMES.rosterDraftTurn,
    env.REDIS_URL,
    async (job) => {
      const { draft_id } = teamDraftTurnJobSchema.parse(job.data);
      return draft_id == null ? drafts.expireOverdue() : drafts.expireTurn(draft_id);
    },
  );
  watch(draftTurnWorker, 'draft turn failed');
  await draftTurnQueue.add(QUEUE_NAMES.rosterDraftTurn, {}, {
    jobId: 'draft-turn-overdue',
    repeat: { every: 15_000 },
  });

  const autoScreenWorker = createWorker<RosterAutoScreenJob>(
    QUEUE_NAMES.rosterAutoScreen,
    env.REDIS_URL,
    async (job) => {
      const parsed = rosterAutoScreenJobSchema.safeParse(job.data);
      if (!parsed.success) {
        logger.warn('invalid auto-screen job payload', { jobId: job.id });
        return;
      }
      const data = parsed.data;
      await updateJobRun(dbWrite, data.job_run_id, {
        status: 'running',
        attempts: job.attemptsMade + 1,
        startedAt: new Date(),
      });
      try {
        const outcome = await withIdempotency(redis, ledger, {
          event_id: data.event_id,
          jobName: QUEUE_NAMES.rosterAutoScreen,
          region: env.REGION,
          lockTtlMs: 15 * 60_000,
          run: () => roster.runAutoScreen(data.edition_id, { job_run_id: data.job_run_id }),
        });
        await updateJobRun(dbWrite, data.job_run_id, {
          status: 'completed',
          output: outcome.result ?? { skipped: true },
          finishedAt: new Date(),
        });
      } catch (error) {
        await updateJobRun(dbWrite, data.job_run_id, {
          status: 'failed',
          error: String(error),
          finishedAt: new Date(),
        });
        throw error;
      }
    },
  );
  watch(autoScreenWorker, 'auto-screen job failed');
  context.closeLast(draftTurnQueue);
}
