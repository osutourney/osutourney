import { QUEUE_NAMES } from '@osutourney/contracts';
import { imageOptimizeResultSchema } from '@osutourney/contracts/media';
import { keptAsUploaded, originalAsset, type ImageOptimizer } from '@osutourney/media';
import { createLogger } from '@osutourney/observability';
import { createRequester } from '@osutourney/queue';

const WAIT_MS = 10_000;
const log = createLogger('api:images');

/**
 * Images are decoded in the worker, so a hostile or huge one cannot take the API down. If the
 * worker does not answer, the upload is stored as it came.
 */
export function createQueuedImageOptimizer(redisUrl: string): ImageOptimizer {
  let request: ReturnType<typeof createRequester> | undefined;
  return async (kind, input, extension) => {
    if (keptAsUploaded(extension)) return originalAsset(kind, input, extension);
    try {
      request ??= createRequester(QUEUE_NAMES.mediaOptimize, redisUrl);
      const result = imageOptimizeResultSchema.parse(
        await request({ kind, extension, data: input.toString('base64') }, WAIT_MS),
      );
      return { buffer: Buffer.from(result.data, 'base64'), extension: result.extension, contentType: result.contentType };
    } catch (error) {
      log.warn('image not optimized; storing the upload', { kind, error: String(error) });
      return originalAsset(kind, input, extension);
    }
  };
}
