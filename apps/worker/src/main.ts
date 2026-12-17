import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnv } from '@osutourney/config';
import {
  QUEUE_NAMES,
  applyAdvancementJobSchema,
  competitionImportJobSchema,
  type CompetitionImportJob,
  healthJobPayloadSchema,
  type HealthJobPayload,
  ircWarmupJobSchema,
  mappoolPackJobSchema,
  type MappoolPackJob,
  notificationJobSchema,
  type NotificationJob,
  lifecycleJobSchema,
  rosterAutoScreenJobSchema,
  type RosterAutoScreenJob,
} from '@osutourney/contracts';
import { createAuditWriter } from '@osutourney/audit';
import {
  applyPendingQualifierAdvancements,
  createOsuMatchFetcher,
  DrizzleBracketRepository,
  DrizzleCompetitionRepository,
  importOsuScores,
  runCompetitionAutomation,
} from '@osutourney/competition';
import { beatmaps, createDbPair, editions, jobRuns, lobbies, mappools } from '@osutourney/database';
import { and, asc, eq, gte, lte } from 'drizzle-orm';
import { createLogger } from '@osutourney/observability';
import { deliverDiscord } from '@osutourney/notify';
import {
  accountKeyForEdition,
  DrizzleEditionRepository,
  readStoredIrcConfig,
  refreshEditionLifecycle,
  shouldWarmupLobbyIrc,
} from '@osutourney/edition';
import {
  createQueue,
  createRedisConnection,
  createWorker,
  withIdempotency,
} from '@osutourney/queue';
import { startDiscordPresence } from '@osutourney/discord-bot';
import { RosterService } from '@osutourney/roster';

async function main() {
  const env = loadEnv();
  const logger = createLogger('worker', env.LOG_LEVEL);
  const { dbRead, dbWrite } = createDbPair(env.DATABASE_WRITE_URL, env.DATABASE_READ_URL);
  const redis = createRedisConnection(env.REDIS_URL);
  const stopDiscordPresence = await startDiscordPresence({
    token: env.DISCORD_BOT_TOKEN,
    redis,
    logger,
  });
  const shutdownPresence = async () => {
    await stopDiscordPresence();
  };
  process.once('SIGTERM', () => { void shutdownPresence(); });
  process.once('SIGINT', () => { void shutdownPresence(); });

  async function tracked<T>(
    jobName: string,
    jobId: string | undefined,
    input: unknown,
    run: () => Promise<T>,
  ) {
    const [record] = await dbWrite.insert(jobRuns).values({
      jobName, jobId, status: 'running', attempts: 1, input: input as Record<string, unknown>,
    }).returning();
    if (!record) throw new Error('Job run could not be created');
    try {
      const result = await run();
      await dbWrite.update(jobRuns).set({
        status: 'completed', output: result as Record<string, unknown>,
        finishedAt: new Date(), updatedAt: new Date(),
      }).where(eq(jobRuns.id, record.id));
      return result;
    } catch (error) {
      await dbWrite.update(jobRuns).set({
        status: 'failed', error: String(error), finishedAt: new Date(), updatedAt: new Date(),
      }).where(eq(jobRuns.id, record.id));
      throw error;
    }
  }

  const worker = createWorker<HealthJobPayload>(
    QUEUE_NAMES.health,
    env.REDIS_URL,
    async (job) => {
      const parsed = healthJobPayloadSchema.safeParse(job.data);
      if (!parsed.success) {
        logger.warn('invalid health job payload', { jobId: job.id });
        return;
      }

      const outcome = await tracked(QUEUE_NAMES.health, job.id, parsed.data, () => withIdempotency(redis, dbWrite, {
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

  worker.on('failed', (job, error) => {
    logger.error('job failed', { jobId: job?.id, error: String(error) });
  });

  const competitionWorker = createWorker<CompetitionImportJob>(
    QUEUE_NAMES.competitionImportOsuScores,
    env.REDIS_URL,
    async (job) => {
      const parsed = competitionImportJobSchema.safeParse(job.data);
      if (!parsed.success) {
        logger.warn('invalid competition import job payload', { jobId: job.id });
        return;
      }
      await tracked(QUEUE_NAMES.competitionImportOsuScores, job.id, parsed.data, () => withIdempotency(redis, dbWrite, {
        event_id: parsed.data.event_id,
        jobName: QUEUE_NAMES.competitionImportOsuScores,
        region: env.REGION,
        run: () => importOsuScores(
          new DrizzleCompetitionRepository(dbRead, dbWrite),
          createAuditWriter(dbWrite),
          parsed.data.lobby_id,
          parsed.data.payload,
          undefined,
          createOsuMatchFetcher(env),
        ),
      }));
    },
  );
  competitionWorker.on('failed', (job, error) => {
    logger.error('competition import job failed', { jobId: job?.id, error: String(error) });
  });

  const mappoolWorker = createWorker<MappoolPackJob>(
    QUEUE_NAMES.mappoolGeneratePack,
    env.REDIS_URL,
    async (job) => {
      const parsed = mappoolPackJobSchema.safeParse(job.data);
      if (!parsed.success) {
        logger.warn('invalid mappool pack job payload', { jobId: job.id });
        return;
      }
      const data = parsed.data;
      await dbWrite.update(jobRuns).set({
        status: 'running',
        attempts: job.attemptsMade + 1,
        startedAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(jobRuns.id, data.job_run_id));
      try {
        const outcome = await withIdempotency(redis, dbWrite, {
          event_id: data.event_id,
          jobName: QUEUE_NAMES.mappoolGeneratePack,
          region: env.REGION,
          run: async () => {
            const [mappool] = await dbRead.select().from(mappools)
              .where(eq(mappools.id, data.mappool_id)).limit(1);
            if (!mappool) throw new Error('Mappool not found');
            const maps = await dbRead.select().from(beatmaps)
              .where(eq(beatmaps.mappool_id, data.mappool_id)).orderBy(asc(beatmaps.index));
            const directory = join(env.STORAGE_ROOT, 'mappools', String(data.mappool_id));
            const file = join(directory, 'pack.json');
            await mkdir(directory, { recursive: true });
            await writeFile(file, JSON.stringify({
              generatedAt: new Date().toISOString(),
              mappool,
              beatmaps: maps,
            }, null, 2), 'utf8');
            await dbWrite.update(jobRuns).set({
              status: 'completed',
              output: { file, beatmapCount: maps.length },
              finishedAt: new Date(),
              updatedAt: new Date(),
            }).where(eq(jobRuns.id, data.job_run_id));
            return file;
          },
        });
        if (outcome.skipped) {
          await dbWrite.update(jobRuns).set({
            status: 'completed',
            output: { skipped: true },
            finishedAt: new Date(),
            updatedAt: new Date(),
          }).where(eq(jobRuns.id, data.job_run_id));
        }
      } catch (error) {
        await dbWrite.update(jobRuns).set({
          status: 'failed',
          error: String(error),
          finishedAt: new Date(),
          updatedAt: new Date(),
        }).where(eq(jobRuns.id, data.job_run_id));
        throw error;
      }
    },
  );
  mappoolWorker.on('failed', (job, error) => {
    logger.error('mappool pack job failed', { jobId: job?.id, error: String(error) });
  });

  const roster = new RosterService({ dbRead, dbWrite }, createAuditWriter(dbWrite));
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
      await dbWrite.update(jobRuns).set({
        status: 'running',
        attempts: job.attemptsMade + 1,
        startedAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(jobRuns.id, data.job_run_id));
      try {
        const outcome = await withIdempotency(redis, dbWrite, {
          event_id: data.event_id,
          jobName: QUEUE_NAMES.rosterAutoScreen,
          region: env.REGION,
          lockTtlMs: 15 * 60_000,
          run: () => roster.runAutoScreen(data.edition_id, { job_run_id: data.job_run_id }),
        });
        await dbWrite.update(jobRuns).set({
          status: 'completed',
          output: outcome.result ?? { skipped: true },
          finishedAt: new Date(),
          updatedAt: new Date(),
        }).where(eq(jobRuns.id, data.job_run_id));
      } catch (error) {
        await dbWrite.update(jobRuns).set({
          status: 'failed',
          error: String(error),
          finishedAt: new Date(),
          updatedAt: new Date(),
        }).where(eq(jobRuns.id, data.job_run_id));
        throw error;
      }
    },
  );
  autoScreenWorker.on('failed', (job, error) => {
    logger.error('auto-screen job failed', { jobId: job?.id, error: String(error) });
  });

  const notificationWorker = createWorker<NotificationJob>(
    QUEUE_NAMES.notifyDeliver,
    env.REDIS_URL,
    async (job) => {
      const parsed = notificationJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid notification job payload');
      await deliverDiscord({ dbRead, dbWrite }, parsed.data, env.DISCORD_BOT_TOKEN);
    },
  );
  notificationWorker.on('failed', (job, error) => {
    logger.error('notification delivery failed', { jobId: job?.id, error: String(error) });
  });

  const lifecycleWorker = createWorker(
    QUEUE_NAMES.editionLifecycle,
    env.REDIS_URL,
    async (job) => {
      const parsed = lifecycleJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid edition lifecycle job payload');
      return tracked(QUEUE_NAMES.editionLifecycle, job.id, parsed.data, async () => {
        const result = await refreshEditionLifecycle(
          new DrizzleEditionRepository(dbRead, dbWrite),
          createAuditWriter(dbWrite),
          undefined,
          new Date(),
          undefined,
          { persistJobRun: false },
        );
        // Rounds follow their dates and brackets follow rounds and teams, without manual steps.
        await runCompetitionAutomation(dbRead, dbWrite, createAuditWriter(dbWrite), new Date(), (editionId, error) => {
          logger.error('competition automation failed', { editionId, error: String(error) });
        });
        return result.output;
      });
    },
  );
  lifecycleWorker.on('failed', (job, error) => {
    logger.error('edition lifecycle failed', { jobId: job?.id, error: String(error) });
  });

  // Billing reconciliation is disabled while donations are deferred.

  const advancementWorker = createWorker(
    QUEUE_NAMES.competitionApplyAdvancement,
    env.REDIS_URL,
    async (job) => {
      const parsed = applyAdvancementJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid apply-advancement job payload');
      return tracked(QUEUE_NAMES.competitionApplyAdvancement, job.id, parsed.data, async () => {
        const result = await applyPendingQualifierAdvancements(
          new DrizzleCompetitionRepository(dbRead, dbWrite),
          new DrizzleBracketRepository(dbRead, dbWrite),
          createAuditWriter(dbWrite),
        );
        return result;
      });
    },
  );
  advancementWorker.on('failed', (job, error) => {
    logger.error('apply-advancement failed', { jobId: job?.id, error: String(error) });
  });

  const ircAccountQueue = createQueue(QUEUE_NAMES.banchoIrcAccount, env.REDIS_URL);
  const ircWarmupWorker = createWorker(
    QUEUE_NAMES.banchoIrcWarmup,
    env.REDIS_URL,
    async (job) => {
      const parsed = ircWarmupJobSchema.safeParse(job.data);
      if (!parsed.success) return;
      return tracked(QUEUE_NAMES.banchoIrcWarmup, job.id, parsed.data, async () => {
        const now = new Date();
        const windowEnd = new Date(now.getTime() + 10 * 60_000);
        const rows = await dbRead.select({
          lobbyId: lobbies.id,
          editionId: lobbies.edition_id,
          scheduledAt: lobbies.scheduledAt,
          editionSettings: editions.settings,
          lobbySettings: lobbies.settings,
        }).from(lobbies)
          .innerJoin(editions, eq(editions.id, lobbies.edition_id))
          .where(and(
            eq(lobbies.status, 'scheduled'),
            gte(lobbies.scheduledAt, now),
            lte(lobbies.scheduledAt, windowEnd),
          ));
        let warmed = 0;
        for (const row of rows) {
          const config = readStoredIrcConfig(
            row.editionId,
            (row.editionSettings ?? {}) as Record<string, unknown>,
          );
          const lobbySettings = (row.lobbySettings ?? {}) as Record<string, unknown>;
          if (!config || !shouldWarmupLobbyIrc({ irc: config, lobbySettings }) || !row.scheduledAt) continue;
          const minutesUntil = (row.scheduledAt.getTime() - now.getTime()) / 60_000;
          if (minutesUntil > config.warmupMinutes) continue;
          await ircAccountQueue.add(QUEUE_NAMES.banchoIrcAccount, {
            event_id: `warm:${row.lobbyId}`,
            type: 'ensure',
            accountKey: accountKeyForEdition(row.editionId),
            lobby_id: row.lobbyId,
            warmupMinutes: config.warmupMinutes,
            requestedAt: now.toISOString(),
          }, {
            jobId: `warm:${row.lobbyId}:${Math.floor(now.getTime() / 60_000)}`,
            attempts: 2,
            removeOnComplete: true,
          });
          warmed += 1;
        }
        return { scanned: rows.length, warmed };
      });
    },
  );
  ircWarmupWorker.on('failed', (job, error) => {
    logger.error('irc warmup failed', { jobId: job?.id, error: String(error) });
  });

  const lifecycleQueue = createQueue(QUEUE_NAMES.editionLifecycle, env.REDIS_URL);
  const advancementQueue = createQueue(QUEUE_NAMES.competitionApplyAdvancement, env.REDIS_URL);
  await lifecycleQueue.add(QUEUE_NAMES.editionLifecycle, { event_id: 'edition-lifecycle-scheduled' }, {
    jobId: 'edition-lifecycle-scheduled',
    repeat: { every: 60_000 },
  });
  await advancementQueue.add(QUEUE_NAMES.competitionApplyAdvancement, { event_id: 'apply-advancement-scheduled' }, {
    jobId: 'apply-advancement-scheduled',
    repeat: { every: 300_000 },
  });
  await ircAccountQueue.add(QUEUE_NAMES.banchoIrcWarmup, {
    event_id: 'irc-warmup-scheduled',
    requestedAt: new Date().toISOString(),
  }, {
    jobId: 'irc-warmup-scheduled',
    repeat: { every: 60_000 },
  });

  logger.info('Worker started', {
    queues: [
      QUEUE_NAMES.health,
      QUEUE_NAMES.competitionImportOsuScores,
      QUEUE_NAMES.mappoolGeneratePack,
      QUEUE_NAMES.rosterAutoScreen,
      QUEUE_NAMES.notifyDeliver,
      QUEUE_NAMES.editionLifecycle,
      QUEUE_NAMES.competitionApplyAdvancement,
      QUEUE_NAMES.banchoIrcWarmup,
      QUEUE_NAMES.banchoIrcAccount,
    ],
    region: env.REGION,
  });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
