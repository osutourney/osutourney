import { createAuditWriter } from '@osutourney/audit';
import {
  createBanchoAffinityStore,
  resolveBanchoWorkerId,
  sweepDeadWorkerAffinities,
} from '@osutourney/bancho-bot';
import { createOsuMatchFetcher, DrizzleCompetitionRepository } from '@osutourney/competition';
import {
  accountKeyForEdition,
  DrizzleEditionRepository,
  recordEditionIrcTest,
} from '@osutourney/edition';
import { loadEnv } from '@osutourney/config';
import {
  QUEUE_NAMES,
  banchoIrcAccountCommandSchema,
  banchoIrcAccountQueueName,
  banchoIrcCommandSchema,
  banchoLobbyCommandSchema,
  banchoLobbyQueueName,
  type BanchoIrcCommand,
  type BanchoLobbyCommand,
} from '@osutourney/contracts';
import { createDbPair, jobRuns } from '@osutourney/database';
import { createLogger } from '@osutourney/observability';
import {
  createQueue,
  createRedisConnection,
  createWorker,
  withIdempotency,
} from '@osutourney/queue';
import { sql } from 'drizzle-orm';
import { createAutorefereeHost } from './autoreferee-host.js';
import { createIrcSessionBroker } from './irc-session-broker.js';
import { startBanchoHealthServer } from './health-server.js';

async function main() {
  const env = loadEnv();
  const role = env.BANCHO_ROLE;
  const resolved = resolveBanchoWorkerId(process.env);
  const workerId = resolved.workerId;
  const accountId = env.BANCHO_ACCOUNT_ID;
  const logger = createLogger(`bancho:${role}`, env.LOG_LEVEL);
  const liveIrc = !env.BANCHO_FAKE && Boolean(env.BANCHO_USERNAME);
  if (role === 'worker' || role === 'all') {
    if (resolved.source === 'random') {
      logger.error('BANCHO_WORKER_ID unset and no HOSTNAME — affinity will not survive restart', { workerId });
      if (liveIrc) {
        throw new Error('Refuse live Bancho worker with random worker id; set hostname or BANCHO_WORKER_ID');
      }
      logger.warn('continuing with random worker id (fake/dev only)', { workerId });
    } else {
      logger.info('bancho worker id resolved', { workerId, source: resolved.source });
    }
  }

  const { dbRead, dbWrite } = createDbPair(env.DATABASE_WRITE_URL, env.DATABASE_READ_URL);
  const redis = createRedisConnection(env.REDIS_URL);
  const affinity = createBanchoAffinityStore(redis);
  const repo = new DrizzleCompetitionRepository(dbRead, dbWrite);
  const audit = createAuditWriter(dbWrite);

  const osuFetcher = createOsuMatchFetcher(process.env);
  const fake = env.BANCHO_FAKE || !env.BANCHO_USERNAME;
  const broker = createIrcSessionBroker({
    dbRead,
    affinity,
    workerId,
    fake,
    fallbackUsername: env.BANCHO_USERNAME || (fake ? 'fake' : undefined),
    fallbackPassword: env.BANCHO_PASSWORD || (fake ? 'fake' : undefined),
  });

  async function accountKeyForLobby(lobbyId: number): Promise<string> {
    const lobby = await repo.getLobby(lobbyId);
    const editionId = Number(lobby?.edition_id ?? (lobby as Record<string, unknown> | undefined)?.editionId);
    if (!Number.isFinite(editionId) || editionId <= 0) throw new Error('lobby_edition_not_found');
    return accountKeyForEdition(editionId);
  }

  const host = role === 'worker' || role === 'all'
    ? await createAutorefereeHost({
      maxConcurrent: env.BANCHO_MAX_CONCURRENT_LOBBIES,
      accountId,
      db: dbRead,
      repo,
      audit,
      affinity,
      osuFetcher,
      resolveIrc: async (accountKey, lobbyId) => {
        const key = accountKey ?? await accountKeyForLobby(lobbyId);
        const client = await broker.ensure(key, lobbyId, 0);
        await broker.activate(key, lobbyId);
        return client;
      },
      onRelease: async (accountKey, lobbyId) => {
        if (accountKey) await broker.release(accountKey, lobbyId);
      },
    })
    : undefined;
  logger.info('autoreferee host ready', {
    role,
    fake,
    maxConcurrent: env.BANCHO_MAX_CONCURRENT_LOBBIES,
    osuFetcher: Boolean(osuFetcher),
  });

  async function tracked<T>(
    jobName: string,
    jobId: string | undefined,
    input: unknown,
    run: () => Promise<T>,
  ) {
    const [record] = await dbWrite.insert(jobRuns).values({
      jobName,
      jobId,
      status: 'running',
      attempts: 1,
      input: input as Record<string, unknown>,
    }).returning();
    if (!record) throw new Error('Job run could not be created');
    try {
      const result = await run();
      await dbWrite.update(jobRuns).set({
        status: 'completed',
        output: (result ?? { ok: true }) as Record<string, unknown>,
        finishedAt: new Date(),
        updatedAt: new Date(),
      }).where(sql`${jobRuns.id} = ${record.id}` as never);
      return result;
    } catch (error) {
      await dbWrite.update(jobRuns).set({
        status: 'failed',
        error: String(error),
        finishedAt: new Date(),
        updatedAt: new Date(),
      }).where(sql`${jobRuns.id} = ${record.id}` as never);
      throw error;
    }
  }

  const closers: Array<() => Promise<void>> = [];
  if (host) closers.push(async () => host.close());
  closers.push(async () => broker.close());

  const healthPort = env.BANCHO_HEALTH_PORT;
  const healthServer = startBanchoHealthServer({
    port: healthPort,
    getSnapshot: () => ({
      ok: true,
      role,
      workerId,
      fake,
      liveLobbies: host?.liveLobbyCount() ?? 0,
      sessions: broker.stats(),
      osuFetcher: Boolean(osuFetcher),
    }),
  });
  closers.push(async () => new Promise<void>((resolve, reject) => {
    healthServer.close((err) => (err ? reject(err) : resolve()));
  }));
  logger.info('bancho health listening', { port: healthPort });

  if (role === 'gateway' || role === 'all') {
    const gatewayRouter = createQueue(QUEUE_NAMES.banchoLobbyDispatch, env.REDIS_URL);
    closers.push(async () => gatewayRouter.close());
    const gatewayWorker = createWorker<BanchoIrcCommand>(
      QUEUE_NAMES.banchoIrcCommands,
      env.REDIS_URL,
      async (job) => {
        const parsed = banchoIrcCommandSchema.safeParse(job.data);
        if (!parsed.success) {
          logger.warn('invalid irc command', { jobId: job.id });
          return;
        }
        await tracked(QUEUE_NAMES.banchoIrcCommands, job.id, parsed.data, () => withIdempotency(redis, dbWrite, {
          event_id: parsed.data.event_id,
          jobName: QUEUE_NAMES.banchoIrcCommands,
          region: env.REGION,
          run: async () => {
            const accountKey = parsed.data.accountKey ?? await accountKeyForLobby(parsed.data.lobby_id);
            const command: BanchoLobbyCommand = {
              ...parsed.data,
              accountKey,
            };
            await gatewayRouter.add(QUEUE_NAMES.banchoLobbyDispatch, command, {
              jobId: `irc-route:${parsed.data.event_id}`,
              attempts: 3,
              removeOnComplete: true,
            });
            logger.info('irc command routed', { type: parsed.data.type, lobby_id: parsed.data.lobby_id, accountKey });
            return { routed: true, accountKey };
          },
        }));
      },
    );
    gatewayWorker.on('failed', (job, error) => {
      logger.error('irc job failed', { jobId: job?.id, error: String(error) });
    });
    closers.push(async () => gatewayWorker.close());
    logger.info('bancho gateway ready', { queue: QUEUE_NAMES.banchoIrcCommands, engine: '@osutourney/autoreferee' });
  }

  if (role === 'worker' || role === 'all') {
    await affinity.registerWorker(workerId);
    const heartbeat = setInterval(() => {
      void affinity.heartbeatWorker(workerId);
    }, 15_000);
    closers.push(async () => clearInterval(heartbeat));

    const processLobbyJob = async (data: BanchoLobbyCommand) => {
      if (!host) throw new Error('bancho_host_unavailable');
      const result = await host.handleLobbyCommand(data);
      logger.info('lobby command handled', { type: data.type, lobby_id: data.lobby_id });
      return (result ?? { ok: true }) as Record<string, unknown>;
    };

    const lobbyQueueName = banchoLobbyQueueName(workerId);
    const lobbyWorker = createWorker<BanchoLobbyCommand>(
      lobbyQueueName,
      env.REDIS_URL,
      async (job) => {
        const parsed = banchoLobbyCommandSchema.safeParse(job.data);
        if (!parsed.success) {
          logger.warn('invalid lobby command', { jobId: job.id });
          return;
        }
        await tracked(lobbyQueueName, job.id, parsed.data, () => withIdempotency(redis, dbWrite, {
          event_id: parsed.data.event_id,
          jobName: lobbyQueueName,
          region: env.REGION,
          run: () => processLobbyJob(parsed.data),
        }));
      },
    );
    lobbyWorker.on('failed', (job, error) => {
      logger.error('lobby job failed', { jobId: job?.id, error: String(error) });
    });
    closers.push(async () => lobbyWorker.close());

    const dispatchQueue = createQueue(QUEUE_NAMES.banchoLobbyDispatch, env.REDIS_URL);
    closers.push(async () => dispatchQueue.close());

    const failoverSweep = setInterval(() => {
      void sweepDeadWorkerAffinities(affinity, dispatchQueue)
        .then((reclaimed) => {
          if (reclaimed.length) {
            logger.warn('reclaimed dead worker lobbies', {
              count: reclaimed.length,
              lobbyIds: reclaimed.map((row) => row.lobbyId),
            });
          }
        })
        .catch((error) => {
          logger.warn('failover sweep failed', { error: String(error) });
        });
    }, 20_000);
    closers.push(async () => clearInterval(failoverSweep));

    const dispatchWorker = createWorker<BanchoLobbyCommand>(
      QUEUE_NAMES.banchoLobbyDispatch,
      env.REDIS_URL,
      async (job) => {
        const parsed = banchoLobbyCommandSchema.safeParse(job.data);
        if (!parsed.success) {
          logger.warn('invalid dispatch command', { jobId: job.id });
          return;
        }
        await tracked(QUEUE_NAMES.banchoLobbyDispatch, job.id, parsed.data, () => withIdempotency(redis, dbWrite, {
          event_id: parsed.data.event_id,
          jobName: QUEUE_NAMES.banchoLobbyDispatch,
          region: env.REGION,
          run: async () => {
            const accountKey = parsed.data.accountKey ?? await accountKeyForLobby(parsed.data.lobby_id);
            const capacity = await broker.capacity(accountKey);
            await affinity.assignLobby({
              lobbyId: parsed.data.lobby_id,
              accountId: accountKey,
              maxConcurrent: capacity.limit,
              preferredWorkerId: workerId,
              accountKey,
            });
            return processLobbyJob({ ...parsed.data, accountKey });
          },
        }));
      },
    );
    dispatchWorker.on('failed', (job, error) => {
      logger.error('dispatch job failed', { jobId: job?.id, error: String(error) });
    });
    closers.push(async () => dispatchWorker.close());

    const editionRepo = new DrizzleEditionRepository(dbRead, dbWrite);
    const ownedAccountQueue = createQueue(banchoIrcAccountQueueName(workerId), env.REDIS_URL);
    closers.push(async () => ownedAccountQueue.close());

    const processAccountCommand = async (data: unknown, routed: boolean) => {
      const parsed = banchoIrcAccountCommandSchema.safeParse(data);
      if (!parsed.success) throw new Error('invalid irc account command');
      const { accountKey, lobby_id: lobbyId, type } = parsed.data;
      if (!routed) {
        const owner = await affinity.getIrcAccountOwner(accountKey);
        if (owner && owner !== workerId) {
          const target = createQueue(banchoIrcAccountQueueName(owner), env.REDIS_URL);
          await target.add(banchoIrcAccountQueueName(owner), parsed.data, {
            jobId: `${parsed.data.event_id}:route:${owner}`,
            attempts: 1,
            removeOnComplete: true,
          });
          await target.close();
          return { routed: true, owner, accountKey };
        }
      }
      if (type === 'ensure') {
        if (!lobbyId) throw new Error('lobby_id required for irc_account.ensure');
        await broker.ensure(accountKey, lobbyId, parsed.data.warmupMinutes);
        return { ok: true, accountKey, warmed: true };
      }
      const result = await broker.test(accountKey);
      const editionId = Number(accountKey.split(':')[1]);
      if (Number.isFinite(editionId)) {
        await recordEditionIrcTest(editionRepo, editionId, result.ok
          ? { ok: true, mode: result.mode }
          : { ok: false, mode: 'failed', error: result.error });
      }
      return { ...result, accountKey };
    };

    const accountWorker = createWorker(
      QUEUE_NAMES.banchoIrcAccount,
      env.REDIS_URL,
      async (job) => processAccountCommand(job.data, false),
    );
    const ownedAccountWorker = createWorker(
      banchoIrcAccountQueueName(workerId),
      env.REDIS_URL,
      async (job) => processAccountCommand(job.data, true),
    );
    closers.push(async () => accountWorker.close());
    closers.push(async () => ownedAccountWorker.close());

    logger.info('bancho lobby worker ready', {
      workerId,
      queue: lobbyQueueName,
      dispatch: QUEUE_NAMES.banchoLobbyDispatch,
      accountBroker: QUEUE_NAMES.banchoIrcAccount,
      engine: '@osutourney/autoreferee',
    });
  }

  const shutdown = async () => {
    logger.info('bancho shutting down');
    for (const close of closers.reverse()) await close();
    await redis.quit();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
