import { readTournament } from '@osutourney/tournament';
import { wasMapPlayed } from '@osutourney/competition';
import { mappoolDirectory } from '../mappool-directory.js';
import { billingDirectory } from '../billing-directory.js';
import { createBlobStore, loadStorageConfig } from '@osutourney/media';
import { loadWorkerEnv } from '@osutourney/config';
import { QUEUE_NAMES } from '@osutourney/contracts';
import {
  mappoolPackJobSchema,
  type MappoolPackJob,
  refreshStarRatingsJobSchema,
} from '@osutourney/contracts/features';
import { createAuditWriter } from '@osutourney/audit';
import { updateJobRun } from '@osutourney/jobs';
import {
  createMappoolStore,
  createOsuBeatmapFetcher,
  refreshPendingStarRatings,
  readMappool,
  buildMappack,
  mirrorDownload,
  packPolicy,
  sweepMappacks,
  patchMappoolRules,
} from '@osutourney/mappool';
import { readEditionWithTournament } from '@osutourney/edition';
import { BillingService, createBillingStore } from '@osutourney/billing';
import { createQueue, createWorker, withIdempotency } from '@osutourney/queue';
import type { WorkerContext } from '../context.js';

/** Mappacks (build and sweep) and star ratings. */
export async function startMappool(context: WorkerContext) {
  const { env, logger, dbRead, dbWrite, ledger, redis, tracked, watch } = context;
  const osuBeatmaps = createOsuBeatmapFetcher(env);
  const storage = createBlobStore(loadStorageConfig(loadWorkerEnv()));
  const mappools = createMappoolStore({ dbRead, dbWrite }, wasMapPlayed);
  const packBilling = new BillingService(createBillingStore({ dbRead, dbWrite }), env, billingDirectory(dbRead));
  async function packPolicyOf(editionId: number) {
    const row = await readEditionWithTournament(dbRead, editionId, readTournament);
    if (!row?.guildId) return 'drop' as const;
    return packPolicy({ status: row.edition.status, donorLapsedAt: await packBilling.donorLapsedAt(String(row.guildId)) });
  }
  const packSweepWorker = createWorker(
    QUEUE_NAMES.mappoolSweepPacks,
    env.REDIS_URL,
    async (job) => tracked(QUEUE_NAMES.mappoolSweepPacks, job.id, job.data, () => (
      sweepMappacks(mappools, storage, packPolicyOf)
    )),
  );
  watch(packSweepWorker, 'mappack sweep failed');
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
            const pack = await buildMappack(mappools, data.mappool_id, {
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
  watch(mappoolWorker, 'mappool pack job failed');

  const starRatingsWorker = createWorker(
    QUEUE_NAMES.mappoolRefreshStarRatings,
    env.REDIS_URL,
    async (job) => {
      const parsed = refreshStarRatingsJobSchema.safeParse(job.data);
      if (!parsed.success) throw new Error('Invalid star ratings job payload');
      if (!osuBeatmaps) return;
      return tracked(QUEUE_NAMES.mappoolRefreshStarRatings, job.id, parsed.data, () => (
        refreshPendingStarRatings(mappools, osuBeatmaps, createAuditWriter(dbWrite), mappoolDirectory(dbRead))
      ));
    },
  );
  watch(starRatingsWorker, 'star ratings refresh failed');

  const starRatingsQueue = createQueue(QUEUE_NAMES.mappoolRefreshStarRatings, env.REDIS_URL);
  await starRatingsQueue.add(QUEUE_NAMES.mappoolRefreshStarRatings, { event_id: 'refresh-star-ratings-scheduled' }, {
    jobId: 'refresh-star-ratings-scheduled',
    repeat: { every: 5 * 60_000 },
  });
  const packSweepQueue = createQueue(QUEUE_NAMES.mappoolSweepPacks, env.REDIS_URL);
  await packSweepQueue.add(QUEUE_NAMES.mappoolSweepPacks, { event_id: 'mappool-sweep-packs-scheduled' }, {
    jobId: 'mappool-sweep-packs-scheduled',
    repeat: { every: 60 * 60_000 },
  });
  context.closeLast(starRatingsQueue, packSweepQueue);
}
