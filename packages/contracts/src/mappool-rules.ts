/**
 * The state of a pool's mappack (`mappools.mappack_*`), written by the API and the worker. A value
 * with the wrong shape is ignored: rows written by older versions must keep loading.
 */
import { z } from 'zod';

const shape = {
  mappackStatus: z.enum(['building', 'ready', 'failed', 'paused']).nullish().catch(undefined),
  mappackError: z.string().nullish().catch(undefined),
  mappackMaps: z.string().nullish().catch(undefined),
};

const mappackStateSchema = z.object(shape).passthrough();

export type MappackStatePatch = { [K in keyof typeof shape]?: z.infer<(typeof shape)[K]> };

export function readMappackState(pool: unknown): z.infer<typeof mappackStateSchema> {
  const parsed = mappackStateSchema.safeParse(pool);
  return parsed.success ? parsed.data : {};
}
