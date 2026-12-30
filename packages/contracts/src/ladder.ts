import { z } from 'zod';
import { idSchema } from './ids.js';
import { jsonRecordSchema } from './json-record.js';

export const upsertPlacementSchema = z.object({
  edition_id: idSchema,
  team_id: idSchema,
  division_id: idSchema,
  position: z.number().int().positive().nullish(),
  points: z.number().int().default(0),
  metadata: jsonRecordSchema.optional(),
});
export type UpsertPlacementDto = z.infer<typeof upsertPlacementSchema>;
/**
 * V1 has no cross-division movement, playoff materialisation, or tryout flow.
 * The legacy `edition_movements` tables remain readable for historical data,
 * but no request schema exposes those actions.
 */
