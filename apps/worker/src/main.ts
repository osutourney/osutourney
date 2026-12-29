import { billingDirectory } from './billing-directory.js';
import { readGuildTournamentSettings } from '@osutourney/tournament';
import { NotifyService } from '@osutourney/notify';
import { rebuildRatings } from '@osutourney/ratings';
import { sendEditionSurveys, sweepFollows } from '@osutourney/community';
import { createBlobStore, loadStorageConfig } from '@osutourney/media';
import { loadWorkerEnv } from '@osutourney/config';
import {
  QUEUE_NAMES,
  healthJobPayloadSchema,
  type HealthJobPayload,
  lifecycleJobSchema,
  rosterAutoScreenJobSchema,
  rosterRefreshStatsJobSchema,
  type RosterAutoScreenJob,
  type RosterRefreshStatsJob,
} from '@osutourney/contracts';
import { ircWarmupJobSchema } from '@osutourney/contracts/bancho-irc';
import { competitionImportJobSchema, type CompetitionImportJob } from '@osutourney/contracts/competition';
import {
  mappoolPackJobSchema,
  type MappoolPackJob,
  refreshStarRatingsJobSchema,
  surveysJobSchema,
  followsJobSchema,
  ratingsJobSchema,
} from '@osutourney/contracts/features';
import { notificationJobSchema, type NotificationJob } from '@osutourney/contracts/platform-features';
import { teamDraftTurnJobSchema, type TeamDraftTurnJob } from '@osutourney/contracts/team-draft';
import { noticeLanguage } from '@osutourney/contracts/tournament-language';
import { createAuditWriter } from '@osutourney/audit';
import { configureRealtime } from '@osutourney/realtime';
import {
  createOsuMatchFetcher,
  DrizzleCompetitionRepository,
  importOsuScores,
  runCompetitionAutomation,
  createCompetitionStore,
  listScheduledLobbiesBetween,
} from '@osutourney/competition';
import { createDbPair, type jobRuns } from '@osutourney/database';
import { createJobRun, createProcessedLedger, pruneScheduledRuns, updateJobRun } from '@osutourney/jobs';
import { createLogger, logUnhandledRejections } from '@osutourney/observability';
import {
  createOsuBeatmapFetcher,
  refreshPendingStarRatings,
  readMappool,
  buildMappack,
  mirrorDownload,
  packPolicy,
  sweepMappacks,
  patchMappoolRules,
} from '@osutourney/mappool';
import { deliverDiscord } from '@osutourney/notify';
import {
  accountKeyForEdition,
  DrizzleEditionRepository,
  readStoredIrcConfig,
  refreshEditionLifecycle,
  readEditionWithTournament,
  shouldWarmupLobbyIrc,
} from '@osutourney/edition';
import { BillingService } from '@osutourney/billing';
import {
  createQueue,
  createRedisConnection,
  createTurnScheduler,
  createWorker,
  withIdempotency,
} from '@osutourney/queue';
import { startDiscordPresence } from '@osutourney/discord-bot';
import { createOsuUserFetcher, RosterService, TeamDraftService } from '@osutourney/roster';

/** Jobs on a timer: their successful runs are only worth keeping for a while. */
const SCHEDULED_JOBS = [
  QUEUE_NAMES.editionLifecycle,
  QUEUE_NAMES.banchoIrcWarmup,
  QUEUE_NAMES.mappoolRefreshStarRatings,
  QUEUE_NAMES.communitySurveys,
  QUEUE_NAMES.communityFollows,
  QUEUE_NAMES.ratingsRebuild,
  QUEUE_NAMES.mappoolSweepPacks,
];

async function main() {
  const env = loadWorkerEnv();
  configureRealtime(env.REDIS_URL);
  const logger = createLogger('worker', env.LOG_LEVEL);
  logUnhandledRejections(logger);
  const { dbRead, dbWrite } = createDbPair(env.DATABASE_WRITE_URL, env.DATABASE_READ_URL);
  const ledger = createProcessedLedger(dbWrite);
  const redis = createRedisConnection(env.REDIS_URL);
  const stopDiscordPresence = await startDiscordPresence({
    token: env.DISCORD_BOT_TOKEN,
    redis,
    logger,
  });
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
      await tracked(QUEUE_NAMES.competitionImportOsuScores, job.id, parsed.data, () => withIdempotency(redis, ledger, {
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

  const osuBeatmaps = createOsuBeatmapFetcher(env);
  const storage = createBlobStore(loadStorageConfig(loadWorkerEnv()));
  const packBilling = new BillingService({ dbRead, dbWrite }, env, billingDirectory(dbRead));
  async function packPolicyOf(editionId: number) {
    const row = await readEditionWithTournament(dbRead, editionId);
    if (!row?.guildId) return 'drop' as const;
    return packPolicy({ status: row.edition.status, donorLapsedAt: await packBilling.donorLapsedAt(String(row.guildId)) });
  }
  const packSweepWorker = createWorker(
    QUEUE_NAMES.mappoolSweepPacks,
    env.REDIS_URL,
    async (job) => tracked(QUEUE_NAMES.mappoolSweepPacks, job.id, job.data, () => (
      sweepMappacks({ dbRead, dbWrite }, storage, packPolicyOf)
    )),
  );
  packSweepWorker.on('failed', (job, error) => {
    logger.error('mappack sweep failed', { jobId: job?.id, error: String(error) });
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
      await updateJobRun(dbWrite, data.job_run_id, {
        status: 'running',
        attempts: job.attemptsMade + 1,
        startedAt: new Date(),
      });
      try {
        const outcome = await withIdempotency(redis, ledger, {
          event_id: data.event_id,
          jobName: QUEUE_NAMES.mappoolGeneratePack,
          region: env.REGION,
          lockTtlMs: 15 * 60_000,
          run: async () => {
            const mappool = await readMappool(dbRead, data.mappool_id);
            if (!mappool) throw new Error('Mappool not found');
            if (await packPolicyOf(mappool.edition_id) !== 'keep') {
              throw new Error('Mappacks need an active donation and an edition that is not over');
            }
            await patchMappoolRules(dbWrite, data.mappool_id, { mappackStatus: 'building', mappackError: null });
            const pack = await buildMappack({ dbRead, dbWrite }, data.mappool_id, {
              describe: (id) => {
                if (!osuBeatmaps) throw new Error('osu! credentials are not configured');
                return osuBeatmaps.lookupBeatmap(id);
              },
              download: mirrorDownload(loadWorkerEnv().MAPPACK_MIRROR_URL || 'https://osu.direct/api/d'),
            }, storage);
            await updateJobRun(dbWrite, data.job_run_id, {
              status: 'completed',
              output: { sets: pack.sets, downloaded: pack.downloaded },
              finishedAt: new Date(),
            });
            return pack.sets;
          },
        });
        if (outcome.skipped) {
          await updateJobRun(dbWrite, data.job_run_id, {
            status: 'completed',
            output: { skipped: true },
            finishedAt: new Date(),
          });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await patchMappoolRules(dbWrite, data.mappool_id, { mappackStatus: 'failed', mappackError: message.slice(0, 200) });
        await updateJobRun(dbWrite, data.job_run_id, {
          status: 'failed',
          error: String(error),
          finishedAt: new Date(),
        });
        throw error;
      }
    },
  );
  mappoolWorker.on('failed', (job, error) => {
    logger.error('mappool pack job failed', { jobId: job?.id, error: String(error) });
  });

  const starRatingsWorker = createWorker(
    QUEUE_NAMES.mappoolRefreshStarRatings,
    env.REDIS_URL,
    async (job) => {
      const parsed = refreshStarRatingsJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid star ratings job payload');
      if (!osuBeatmaps) return;
      return tracked(QUEUE_NAMES.mappoolRefreshStarRatings, job.id, parsed.data, () => (
        refreshPendingStarRatings({ dbRead, dbWrite }, osuBeatmaps, createAuditWriter(dbWrite))
      ));
    },
  );
  starRatingsWorker.on('failed', (job, error) => {
    logger.error('star ratings refresh failed', { jobId: job?.id, error: String(error) });
  });

  const surveyNotify = new NotifyService({ dbRead, dbWrite }, createQueue(QUEUE_NAMES.notifyDeliver, env.REDIS_URL), {
            ofEdition: async (id) => (await readEditionWithTournament(dbRead, id))?.tournamentSettings,
            ofGuild: (guildId) => readGuildTournamentSettings(dbRead, guildId),
          });
  const surveysWorker = createWorker(
    QUEUE_NAMES.communitySurveys,
    env.REDIS_URL,
    async (job) => {
      const parsed = surveysJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid edition surveys job payload');
      return tracked(QUEUE_NAMES.communitySurveys, job.id, parsed.data, () => sendEditionSurveys(
        { dbRead, dbWrite },
        async (edition, discordId, userId) => {
          const site = env.FRONTEND_URL.replace(/\/+$/, '');
          const language = noticeLanguage(edition.tournamentSettings);
          await surveyNotify.enqueue({
            channel: `dm:${discordId}`,
            edition_id: edition.id,
            user_id: userId,
            template: 'edition_survey',
            payload: {},
            vars: {
              editionName: `${edition.tournamentName} · ${edition.name}`,
              surveyUrl: `${site}/${language}/tournaments/${edition.tournamentId}/editions/${edition.id}#reviews`,
            },
          });
        },
      ));
    },
  );
  surveysWorker.on('failed', (job, error) => {
    logger.error('edition surveys failed', { jobId: job?.id, error: String(error) });
  });

  const followsWorker = createWorker(
    QUEUE_NAMES.communityFollows,
    env.REDIS_URL,
    async (job) => {
      const parsed = followsJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid follows job payload');
      return tracked(QUEUE_NAMES.communityFollows, job.id, parsed.data, () => sweepFollows(
        { dbRead, dbWrite },
        async ({ event, discordId, userId, item }) => {
          const site = env.FRONTEND_URL.replace(/\/+$/, '');
          const language = noticeLanguage(item?.tournamentSettings);
          const edition = item ? `${site}/${language}/tournaments/${item.tournamentId}/editions/${item.editionId}` : '';
          await surveyNotify.enqueue({
            channel: `dm:${discordId}`,
            edition_id: item?.editionId,
            user_id: userId,
            template: 'follow_update',
            payload: {},
            vars: {
              event,
              matchup: item?.matchup,
              editionName: item?.editionName ?? '',
              at: item?.scheduledAt ? Math.floor(item.scheduledAt.getTime() / 1000) : 0,
              url: !item ? '' : item.key.startsWith('match:') ? `${edition}/matches/${item.key.slice(6)}` : `${edition}/lobbies`,
            },
          });
        },
      ));
    },
  );
  followsWorker.on('failed', (job, error) => {
    logger.error('follow notices failed', { jobId: job?.id, error: String(error) });
  });

  const ratingsWorker = createWorker(
    QUEUE_NAMES.ratingsRebuild,
    env.REDIS_URL,
    async (job) => {
      const parsed = ratingsJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid ratings job payload');
      return tracked(QUEUE_NAMES.ratingsRebuild, job.id, parsed.data, () => rebuildRatings({ dbRead, dbWrite }));
    },
  );
  ratingsWorker.on('failed', (job, error) => {
    logger.error('ratings rebuild failed', { jobId: job?.id, error: String(error) });
  });

  const roster = new RosterService({ dbRead, dbWrite }, createAuditWriter(dbWrite), createOsuUserFetcher(loadWorkerEnv()));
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
  refreshStatsWorker.on('failed', (job, error) => {
    logger.error('player stats refresh failed', { jobId: job?.id, error: String(error) });
  });

  // The draft row says whether the turn is over, so running a job twice changes nothing.
  const draftTurnQueue = createQueue(QUEUE_NAMES.rosterDraftTurn, env.REDIS_URL);
  const drafts = new TeamDraftService({ dbRead, dbWrite }, createAuditWriter(dbWrite), createTurnScheduler(draftTurnQueue));
  const draftTurnWorker = createWorker<TeamDraftTurnJob>(
    QUEUE_NAMES.rosterDraftTurn,
    env.REDIS_URL,
    async (job) => {
      const { draft_id } = teamDraftTurnJobSchema.parse(job.data);
      return draft_id == null ? drafts.expireOverdue() : drafts.expireTurn(draft_id);
    },
  );
  draftTurnWorker.on('failed', (job, error) => {
    logger.error('draft turn failed', { jobId: job?.id, error: String(error) });
  });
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
    // A survey or a followed match queues hundreds at once; opening DMs that fast gets a bot flagged.
    { max: 5, duration: 1000 },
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
        await runCompetitionAutomation(createCompetitionStore(dbRead), createCompetitionStore(dbWrite), createAuditWriter(dbWrite), new Date(), (editionId, error) => {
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

  const ircAccountQueue = createQueue(QUEUE_NAMES.banchoIrcAccount, env.REDIS_URL);
  const ircWarmupQueue = createQueue(QUEUE_NAMES.banchoIrcWarmup, env.REDIS_URL);
  const ircWarmupWorker = createWorker(
    QUEUE_NAMES.banchoIrcWarmup,
    env.REDIS_URL,
    async (job) => {
      const parsed = ircWarmupJobSchema.safeParse(job.data);
      if (!parsed.success) return;
      return tracked(QUEUE_NAMES.banchoIrcWarmup, job.id, parsed.data, async () => {
        const now = new Date();
        const windowEnd = new Date(now.getTime() + 10 * 60_000);
        const rows = await listScheduledLobbiesBetween(dbRead, now, windowEnd);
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
            jobId: `warm-${row.lobbyId}-${Math.floor(now.getTime() / 60_000)}`,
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
  await lifecycleQueue.add(QUEUE_NAMES.editionLifecycle, { event_id: 'edition-lifecycle-scheduled' }, {
    jobId: 'edition-lifecycle-scheduled',
    repeat: { every: 60_000 },
  });
  const starRatingsQueue = createQueue(QUEUE_NAMES.mappoolRefreshStarRatings, env.REDIS_URL);
  await starRatingsQueue.add(QUEUE_NAMES.mappoolRefreshStarRatings, { event_id: 'refresh-star-ratings-scheduled' }, {
    jobId: 'refresh-star-ratings-scheduled',
    repeat: { every: 5 * 60_000 },
  });
  const surveysQueue = createQueue(QUEUE_NAMES.communitySurveys, env.REDIS_URL);
  await surveysQueue.add(QUEUE_NAMES.communitySurveys, { event_id: 'edition-surveys-scheduled' }, {
    jobId: 'edition-surveys-scheduled',
    repeat: { every: 5 * 60_000 },
  });
  const packSweepQueue = createQueue(QUEUE_NAMES.mappoolSweepPacks, env.REDIS_URL);
  await packSweepQueue.add(QUEUE_NAMES.mappoolSweepPacks, { event_id: 'mappool-sweep-packs-scheduled' }, {
    jobId: 'mappool-sweep-packs-scheduled',
    repeat: { every: 60 * 60_000 },
  });
  const followsQueue = createQueue(QUEUE_NAMES.communityFollows, env.REDIS_URL);
  await followsQueue.add(QUEUE_NAMES.communityFollows, { event_id: 'community-follows-scheduled' }, {
    jobId: 'community-follows-scheduled',
    repeat: { every: 60_000 },
  });
  const ratingsQueue = createQueue(QUEUE_NAMES.ratingsRebuild, env.REDIS_URL);
  await ratingsQueue.add(QUEUE_NAMES.ratingsRebuild, { event_id: 'ratings-rebuild-scheduled' }, {
    jobId: 'ratings-rebuild-scheduled',
    repeat: { every: 15 * 60_000 },
  });
  // Up to 1.17 the scan was queued on the account queue, where nobody understood it.
  await ircAccountQueue.removeRepeatable(QUEUE_NAMES.banchoIrcWarmup, { every: 60_000 }, 'irc-warmup-scheduled');
  await ircWarmupQueue.add(QUEUE_NAMES.banchoIrcWarmup, {
    event_id: 'irc-warmup-scheduled',
    requestedAt: new Date().toISOString(),
  }, {
    jobId: 'irc-warmup-scheduled',
    repeat: { every: 60_000 },
  });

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
    await Promise.allSettled([
      worker, competitionWorker, mappoolWorker, starRatingsWorker, surveysWorker, followsWorker, ratingsWorker, refreshStatsWorker, draftTurnWorker,
      autoScreenWorker, notificationWorker, lifecycleWorker, ircWarmupWorker, packSweepWorker,
    ].map((row) => row.close()));
    await Promise.allSettled([
      draftTurnQueue, ircAccountQueue, ircWarmupQueue, lifecycleQueue, starRatingsQueue, surveysQueue, followsQueue, ratingsQueue,
      packSweepQueue,
    ].map((row) => row.close()));
    await Promise.allSettled([stopDiscordPresence(), redis.quit()]);
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());

  logger.info('Worker started', {
    queues: [
      QUEUE_NAMES.health,
      QUEUE_NAMES.competitionImportOsuScores,
      QUEUE_NAMES.mappoolGeneratePack,
      QUEUE_NAMES.mappoolRefreshStarRatings,
      QUEUE_NAMES.rosterAutoScreen,
      QUEUE_NAMES.rosterRefreshStats,
      QUEUE_NAMES.rosterDraftTurn,
      QUEUE_NAMES.notifyDeliver,
      QUEUE_NAMES.communitySurveys,
      QUEUE_NAMES.communityFollows,
      QUEUE_NAMES.ratingsRebuild,
      QUEUE_NAMES.mappoolSweepPacks,
      QUEUE_NAMES.editionLifecycle,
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
