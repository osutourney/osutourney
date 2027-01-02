import { loadWorkerEnv } from '@osutourney/config';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { configureRealtime } from '@osutourney/realtime';
import { createDbPair } from '@osutourney/database';
import { createJobRun, createProcessedLedger, pruneScheduledRuns, updateJobRun } from '@osutourney/jobs';
import { createLogger, logUnhandledRejections } from '@osutourney/observability';
import { createRedisConnection } from '@osutourney/queue';
import { startDiscordPresence } from '@osutourney/discord-bot';
import { runsRole } from './roles.js';
/** Jobs on a timer: their successful runs are only worth keeping for a while. */
const SCHEDULED_JOBS = [
  QUEUE_NAMES.editionLifecycle,
  QUEUE_NAMES.banchoIrcWarmup,
  QUEUE_NAMES.mappoolRefreshStarRatings,
  QUEUE_NAMES.communitySurveys,
  QUEUE_NAMES.communityFollows,
  QUEUE_NAMES.communityStaffShifts,
  QUEUE_NAMES.discordMemberRoles,
  QUEUE_NAMES.discordPosts,
  QUEUE_NAMES.ratingsRebuild,
  QUEUE_NAMES.mappoolSweepPacks,
];

/** What every consumer shares, and what has to be closed when the process stops. */
export async function createWorkerContext() {
  const env = loadWorkerEnv();
  configureRealtime(env.REDIS_URL);
  const logger = createLogger(env.WORKER_ROLE === 'all' ? 'worker' : `worker:${env.WORKER_ROLE}`, env.LOG_LEVEL);
  logUnhandledRejections(logger);
  const { dbRead, dbWrite } = createDbPair(env.DATABASE_WRITE_URL, env.DATABASE_READ_URL);
  const ledger = createProcessedLedger(dbWrite);
  const redis = createRedisConnection(env.REDIS_URL);
  const stopDiscordPresence = runsRole(env.WORKER_ROLE, 'discord')
    ? await startDiscordPresence({ token: env.DISCORD_BOT_TOKEN, redis, logger })
    : () => undefined;
  async function tracked<T>(
    jobName: string,
    jobId: string | undefined,
    input: unknown,
    run: () => Promise<T>,
  ) {
    const [record] = await createJobRun(dbWrite, {
      jobName, jobId, status: 'running', attempts: 1, input: input as Record<string, unknown>,
    });
    if (!record) throw new Error('Job run could not be created');
    try {
      const result = await run();
      await updateJobRun(dbWrite, record.id, {
        status: 'completed', output: result as Record<string, unknown>,
        finishedAt: new Date(),
      });
      return result;
    } catch (error) {
      await updateJobRun(dbWrite, record.id, {
        status: 'failed', error: String(error), finishedAt: new Date(),
      });
      throw error;
    }
  }

  const workers: Array<{ close(): Promise<unknown> }> = [];
  const queues: Array<{ close(): Promise<unknown> }> = [];
  /** Logs the jobs a worker gives up on, and closes it on shutdown. */
  function watch(
    worker: { on(event: 'failed', listener: (job: { id?: string } | undefined, error: Error) => void): unknown; close(): Promise<unknown> },
    message: string,
  ) {
    worker.on('failed', (job, error) => {
      logger.error(message, { jobId: job?.id, error: String(error) });
    });
    workers.push(worker);
  }
  /** Queues close after the workers. */
  const closeLast = (...rows: typeof queues) => { queues.push(...rows); };

  const pruneRuns = () => pruneScheduledRuns(dbWrite, SCHEDULED_JOBS, new Date()).catch((error) => {
    logger.warn('job runs prune failed', { error: String(error) });
  });
  void pruneRuns();
  const pruneTimer = setInterval(() => void pruneRuns(), 60 * 60_000);

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    logger.info('Worker stopping');
    clearInterval(pruneTimer);
    // Closing a worker waits for the job it is running; queues go after them.
    await Promise.allSettled(workers.map((row) => row.close()));
    await Promise.allSettled(queues.map((row) => row.close()));
    await Promise.allSettled([stopDiscordPresence(), redis.quit()]);
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());

  return { env, logger, dbRead, dbWrite, ledger, redis, tracked, watch, closeLast };
}

export type WorkerContext = Awaited<ReturnType<typeof createWorkerContext>>;
