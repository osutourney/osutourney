import { configureSecrets } from '@osutourney/domain-kit';
import { competitionSources } from '@osutourney/wiring';
import { editionRepository } from './edition-repository.js';
import { readTournament } from '@osutourney/tournament';
import { readEditionWithTournament } from '@osutourney/edition';
import { readGuildTournamentSettings } from '@osutourney/tournament';
import { randomUUID } from 'node:crypto';
import { createAuditWriter } from '@osutourney/audit';
import { configureRealtime } from '@osutourney/realtime';
import {
  createBanchoAffinityStore,
  reclaimLobbyToDispatch,
  resolveBanchoWorkerId,
  sweepDeadWorkerAffinities,
} from '@osutourney/bancho-bot';
import { createOsuMatchFetcher, createBracketRepository, createCompetitionRepository } from '@osutourney/competition';
import {
  accountKeyForEdition,
  recordEditionIrcTest,
} from '@osutourney/edition';
import { loadBanchoEnv } from '@osutourney/config';
import { QUEUE_NAMES, banchoIrcAccountQueueName, banchoLobbyQueueName } from '@osutourney/contracts';
import { banchoIrcAccountCommandSchema } from '@osutourney/contracts/bancho-irc';
import {
  banchoIrcCommandSchema,
  banchoLobbyCommandSchema,
  type BanchoIrcCommand,
  type BanchoLobbyCommand,
} from '@osutourney/contracts/competition';
import { createDbPair } from '@osutourney/database';
import { createLogger, logUnhandledRejections } from '@osutourney/observability';
import { createQueuePool, createQueue, createRedisConnection, createWorker, withIdempotency } from '@osutourney/queue';
import { createProcessedLedger, createJobRun, updateJobRun } from '@osutourney/jobs';

import { NotifyService, createNotificationStore } from '@osutourney/notify';
import { createAutorefereeHost } from './autoreferee-host.js';
import { createStaffAlert } from './staff-alert.js';
import { createIrcSessionBroker } from './irc-session-broker.js';
import { startBanchoHealthServer } from './health-server.js';

/** Orders that make this account referee the lobby; the rest only need whoever has the connection. */
const REFEREE_COMMANDS: ReadonlySet<BanchoLobbyCommand['type']> = new Set(['start_auto_ref', 'failover_resume']);

async function main() {
  const env = loadBanchoEnv();
  configureSecrets({ key: env.TOKEN_ENCRYPTION_KEY, production: env.NODE_ENV === 'production' });
  configureRealtime(env.REDIS_URL);
  const role = env.BANCHO_ROLE;
  const resolved = resolveBanchoWorkerId(env);
  // Each run has its own id: a restart (or the overlap of a deploy) is another worker, so the
  // matches of the previous one are seen as orphans and taken over.
  const workerId = `${resolved.workerId}-${randomUUID().slice(0, 8)}`;
  const accountId = env.BANCHO_ACCOUNT_ID;
  const logger = createLogger(`bancho:${role}`, env.LOG_LEVEL);
  logUnhandledRejections(logger);
  const liveIrc = !env.BANCHO_FAKE;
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

  const ledger = createProcessedLedger(dbWrite);
  const redis = createRedisConnection(env.REDIS_URL);
  const affinity = createBanchoAffinityStore(redis);
  const repo = createCompetitionRepository(dbRead, dbWrite, competitionSources);
  const audit = createAuditWriter(dbWrite);

  const osuFetcher = createOsuMatchFetcher(loadBanchoEnv());
  // The global account is only a fallback: an edition with its own credentials must connect with them.
  const fake = env.BANCHO_FAKE;
  const broker = createIrcSessionBroker({
    // Another worker referees those matches now: two referees must not share a room.
    onLeaseLost: (accountKey) => host?.abandonAccount(accountKey) ?? Promise.resolve(),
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
      brackets: createBracketRepository(dbRead, dbWrite, competitionSources),
      audit,
      affinity,
      osuFetcher,
      alertStaff: createStaffAlert({
        db: dbRead,
        repo,
        notify: new NotifyService(createNotificationStore({ dbRead, dbWrite }), createQueue(QUEUE_NAMES.notifyDeliver, env.REDIS_URL), {
            ofEdition: async (id) => (await readEditionWithTournament(dbRead, id, readTournament))?.tournamentSettings,
            ofGuild: (guildId) => readGuildTournamentSettings(dbRead, guildId),
          }),
      }),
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
    const [record] = await createJobRun(dbWrite, {
      jobName,
      jobId,
      status: 'running',
      attempts: 1,
      input: input as Record<string, unknown>,
    });
    if (!record) throw new Error('Job run could not be created');
    try {
      const result = await run();
      await updateJobRun(dbWrite, record.id, {
        status: 'completed',
        output: (result ?? { ok: true }) as Record<string, unknown>,
        finishedAt: new Date(),
      });
      return result;
    } catch (error) {
      await updateJobRun(dbWrite, record.id, {
        status: 'failed',
        error: String(error),
        finishedAt: new Date(),
      });
      throw error;
    }
  }

  const queues = createQueuePool(env.REDIS_URL);
  const timers: Array<ReturnType<typeof setInterval>> = [];
  const workers: Array<{ close(): Promise<void> }> = [];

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
  logger.info('bancho health listening', { port: healthPort });

  if (role === 'gateway' || role === 'all') {
    const gatewayRouter = queues.get(QUEUE_NAMES.banchoLobbyDispatch);
    const gatewayWorker = createWorker<BanchoIrcCommand>(
      QUEUE_NAMES.banchoIrcCommands,
      env.REDIS_URL,
      async (job) => {
        const parsed = banchoIrcCommandSchema.safeParse(job.data);
        if (!parsed.success) {
          logger.warn('invalid irc command', { jobId: job.id });
          return;
        }
        await tracked(QUEUE_NAMES.banchoIrcCommands, job.id, parsed.data, () => withIdempotency(redis, ledger, {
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
              jobId: parsed.data.event_id,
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
    workers.push(gatewayWorker);
    logger.info('bancho gateway ready', { queue: QUEUE_NAMES.banchoIrcCommands, engine: '@osutourney/autoreferee' });
  }

  if (role === 'worker' || role === 'all') {
    await affinity.registerWorker(workerId);
    timers.push(setInterval(() => {
      void affinity.heartbeatWorker(workerId).catch((error) => {
        logger.warn('worker heartbeat failed', { error: String(error) });
      });
    }, 15_000));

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
        await tracked(lobbyQueueName, job.id, parsed.data, () => withIdempotency(redis, ledger, {
          event_id: parsed.data.event_id,
          jobName: lobbyQueueName,
          region: env.REGION,
          run: async () => {
            if (!REFEREE_COMMANDS.has(parsed.data.type)) return processLobbyJob(parsed.data);
            // A failed start released the lobby: its retry has to take it again.
            const accountKey = parsed.data.accountKey ?? await accountKeyForLobby(parsed.data.lobby_id);
            const owner = (await affinity.assignLobby({
              lobbyId: parsed.data.lobby_id,
              accountId: accountKey,
              maxConcurrent: (await broker.capacity(accountKey)).limit,
              preferredWorkerId: workerId,
              accountKey,
            })).workerId;
            const command = { ...parsed.data, accountKey };
            if (owner === workerId) return processLobbyJob(command);
            const queueName = banchoLobbyQueueName(owner);
            await queues.get(queueName).add(queueName, command, { jobId: command.event_id });
            return { routed: true, workerId: owner };
          },
        }));
      },
    );
    lobbyWorker.on('failed', (job, error) => {
      logger.error('lobby job failed', { jobId: job?.id, error: String(error) });
    });
    workers.push(lobbyWorker);

    const dispatchQueue = queues.get(QUEUE_NAMES.banchoLobbyDispatch);

    timers.push(setInterval(() => {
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
    }, 20_000));

    const dispatchWorker = createWorker<BanchoLobbyCommand>(
      QUEUE_NAMES.banchoLobbyDispatch,
      env.REDIS_URL,
      async (job) => {
        const parsed = banchoLobbyCommandSchema.safeParse(job.data);
        if (!parsed.success) {
          logger.warn('invalid dispatch command', { jobId: job.id });
          return;
        }
        await tracked(QUEUE_NAMES.banchoLobbyDispatch, job.id, parsed.data, () => withIdempotency(redis, ledger, {
          event_id: parsed.data.event_id,
          jobName: QUEUE_NAMES.banchoLobbyDispatch,
          region: env.REGION,
          run: async () => {
            const accountKey = parsed.data.accountKey ?? await accountKeyForLobby(parsed.data.lobby_id);
            const command: BanchoLobbyCommand = { ...parsed.data, accountKey };
            const target = REFEREE_COMMANDS.has(command.type)
              ? (await affinity.assignLobby({
                lobbyId: command.lobby_id,
                accountId: accountKey,
                maxConcurrent: (await broker.capacity(accountKey)).limit,
                preferredWorkerId: workerId,
                accountKey,
              })).workerId
              : await affinity.findWorker(command.lobby_id, accountKey) ?? workerId;
            if (target === workerId) return processLobbyJob(command);
            // The connection of the account, or the match, lives in another worker.
            const queueName = banchoLobbyQueueName(target);
            await queues.get(queueName).add(queueName, command, { jobId: command.event_id });
            return { routed: true, workerId: target };
          },
        }));
      },
    );
    dispatchWorker.on('failed', (job, error) => {
      logger.error('dispatch job failed', { jobId: job?.id, error: String(error) });
    });
    workers.push(dispatchWorker);

    const editionRepo = editionRepository(dbRead, dbWrite);

    const processAccountCommand = async (data: unknown, routed: boolean) => {
      const parsed = banchoIrcAccountCommandSchema.safeParse(data);
      if (!parsed.success) throw new Error('invalid irc account command');
      const { accountKey, lobby_id: lobbyId, type } = parsed.data;
      if (!routed) {
        const owner = await affinity.getIrcAccountOwner(accountKey);
        if (owner && owner !== workerId) {
          const queueName = banchoIrcAccountQueueName(owner);
          await queues.get(queueName).add(queueName, parsed.data, {
            attempts: 1,
            removeOnComplete: true,
          });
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
    for (const worker of [accountWorker, ownedAccountWorker]) {
      worker.on('failed', (job, error) => {
        logger.error('irc account job failed', { jobId: job?.id, error: String(error) });
      });
      workers.push(worker);
    }

    logger.info('bancho lobby worker ready', {
      workerId,
      queue: lobbyQueueName,
      dispatch: QUEUE_NAMES.banchoLobbyDispatch,
      accountBroker: QUEUE_NAMES.banchoIrcAccount,
      engine: '@osutourney/autoreferee',
    });
  }

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    logger.info('bancho shutting down');
    for (const timer of timers) clearInterval(timer);
    await Promise.allSettled(workers.map((worker) => worker.close()));
    // Matches go on in another worker: the connection is freed before asking anyone to take them.
    const orphans = await host?.close() ?? [];
    await broker.close();
    await affinity.unregisterWorker(workerId);
    for (const lobbyId of orphans) {
      await reclaimLobbyToDispatch(affinity, queues.get(QUEUE_NAMES.banchoLobbyDispatch), lobbyId, 'auto');
    }
    if (orphans.length) logger.info('matches handed over', { lobbyIds: orphans });
    // Commands still queued for this run would never be read: the next worker gets another id.
    if (role === 'worker' || role === 'all') {
      const own = queues.get(banchoLobbyQueueName(workerId));
      const pending = await own.getJobs(['waiting', 'delayed', 'prioritized']);
      for (const job of pending) {
        await queues.get(QUEUE_NAMES.banchoLobbyDispatch)
          .add(QUEUE_NAMES.banchoLobbyDispatch, job.data, { delay: 2_000 });
        await job.remove();
      }
    }
    await queues.close();
    healthServer.close();
    await redis.quit();
    process.exit(0);
  };
  const stop = () => {
    shutdown().catch((error) => {
      logger.error('bancho shutdown failed', { error: String(error) });
      process.exit(1);
    });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
