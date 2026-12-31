import { competitionSources, runSingleDivisionAssignment } from '@osutourney/wiring';
import { editionRepository } from '../edition-repository.js';
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';
import { QUEUE_NAMES, lifecycleJobSchema } from '@osutourney/contracts';
import { ircWarmupJobSchema } from '@osutourney/contracts/bancho-irc';
import { createAuditWriter } from '@osutourney/audit';
import {
  runCompetitionAutomation,
  createCompetitionStore,
  listScheduledLobbiesBetween,
} from '@osutourney/competition';
import {
  accountKeyForEdition,
  readStoredIrcConfig,
  refreshEditionLifecycle,
  shouldWarmupLobbyIrc,
} from '@osutourney/edition';
import { createQueue, createWorker } from '@osutourney/queue';
import type { WorkerContext } from '../context.js';

/** Edition lifecycle and the warm-up of lobby IRC accounts. */
export async function startEdition(context: WorkerContext) {
  const { env, logger, dbRead, dbWrite, tracked, watch } = context;
  const lifecycleWorker = createWorker(
    QUEUE_NAMES.editionLifecycle,
    env.REDIS_URL,
    async (job) => {
      const parsed = lifecycleJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid edition lifecycle job payload');
      return tracked(QUEUE_NAMES.editionLifecycle, job.id, parsed.data, async () => {
        const result = await refreshEditionLifecycle(
          editionRepository(dbRead, dbWrite),
          createAuditWriter(dbWrite),
          undefined,
          new Date(),
          undefined,
          { persistJobRun: false },
        );
        await runSingleDivisionAssignment(dbRead, dbWrite, (editionId, error) => {
          logger.error('single division assignment failed', { editionId, error: String(error) });
        });
        // Rounds follow their dates and brackets follow rounds and teams, without manual steps.
        await runCompetitionAutomation(createCompetitionStore(dbRead, competitionSources), createCompetitionStore(dbWrite, competitionSources), createAuditWriter(dbWrite), new Date(), (editionId, error) => {
          logger.error('competition automation failed', { editionId, error: String(error) });
        });
        return result.output;
      });
    },
  );
  watch(lifecycleWorker, 'edition lifecycle failed');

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
        const rows = await listScheduledLobbiesBetween(dbRead, now, windowEnd, competitionSources);
        let warmed = 0;
        for (const row of rows) {
          const config = readStoredIrcConfig(row.editionId, row.editionSettings);
          const lobbySettings = readLobbySettings(row.lobbySettings);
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
  watch(ircWarmupWorker, 'irc warmup failed');

  const lifecycleQueue = createQueue(QUEUE_NAMES.editionLifecycle, env.REDIS_URL);
  await lifecycleQueue.add(QUEUE_NAMES.editionLifecycle, { event_id: 'edition-lifecycle-scheduled' }, {
    jobId: 'edition-lifecycle-scheduled',
    repeat: { every: 60_000 },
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
  context.closeLast(ircAccountQueue, ircWarmupQueue, lifecycleQueue);
}
