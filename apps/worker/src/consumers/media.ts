import { QUEUE_NAMES } from '@osutourney/contracts';
import { imageOptimizeJobSchema, type ImageOptimizeResult } from '@osutourney/contracts/media';
import { optimizeImageAsset } from '@osutourney/media';
import { createWorker } from '@osutourney/queue';
import type { WorkerContext } from '../context.js';

/** Re-encodes the uploads the API is waiting on. */
export async function startMedia(context: WorkerContext) {
  const { env, watch } = context;
  const worker = createWorker(QUEUE_NAMES.mediaOptimize, env.REDIS_URL, async (job): Promise<ImageOptimizeResult> => {
    const { kind, extension, data } = imageOptimizeJobSchema.parse(job.data);
    const asset = await optimizeImageAsset(kind, Buffer.from(data, 'base64'), extension);
    return { data: asset.buffer.toString('base64'), extension: asset.extension, contentType: asset.contentType };
  });
  watch(worker, 'image optimize failed');
}
