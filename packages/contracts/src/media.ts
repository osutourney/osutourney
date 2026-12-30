import { z } from 'zod';

export const assetKindSchema = z.enum(['icon', 'cover', 'banner', 'favicon', 'background']);

/** An upload the API asks the worker to re-encode. The bytes travel in base64: 5 MB at most. */
export const imageOptimizeJobSchema = z.object({
  kind: assetKindSchema,
  extension: z.string(),
  data: z.string(),
});
export type ImageOptimizeJob = z.infer<typeof imageOptimizeJobSchema>;

export const imageOptimizeResultSchema = z.object({
  data: z.string(),
  extension: z.enum(['.webp', '.ico', '.gif']),
  contentType: z.string(),
});
export type ImageOptimizeResult = z.infer<typeof imageOptimizeResultSchema>;
