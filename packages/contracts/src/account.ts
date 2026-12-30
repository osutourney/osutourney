import { z } from 'zod';
import { seasonHemisphereSchema, seasonSkinPreferenceSchema } from './seasonal-skin.js';

export const apiKeyAccessModeSchema = z.enum(['read', 'write']);
export type ApiKeyAccessMode = z.infer<typeof apiKeyAccessModeSchema>;

/** Create a guild-scoped integration API key (`ot_…`). */
export const createUserApiKeySchema = z.object({
  name: z.string().min(1).max(128),
  guild_id: z.string().min(1).max(32),
  access_mode: apiKeyAccessModeSchema.default('read'),
  /** `"all"` or a non-empty list of tournament ids hosted by that guild. */
  tournament_ids: z.union([
    z.literal('all'),
    z.array(z.coerce.number().int().positive()).min(1),
  ]).default('all'),
});
export type CreateUserApiKeyDto = z.infer<typeof createUserApiKeySchema>;
export const userThemeSchema = z.enum(['light', 'dark', 'system']);
export type UserTheme = z.infer<typeof userThemeSchema>;
/** Per-user preferences persisted server-side (theme in profile, timezone column). */
export const updateUserPreferencesSchema = z
  .object({
    theme: userThemeSchema.optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    /** Seasonal platform skin: auto by calendar, forced season, or off. */
    seasonSkin: seasonSkinPreferenceSchema.optional(),
    /** Hemisphere used when `seasonSkin` is `auto`. */
    seasonHemisphere: seasonHemisphereSchema.optional(),
  })
  .refine(
    (value) =>
      value.theme !== undefined ||
      value.timezone !== undefined ||
      value.seasonSkin !== undefined ||
      value.seasonHemisphere !== undefined,
    { message: 'At least one preference is required' },
  );
export type UpdateUserPreferencesInput = z.infer<typeof updateUserPreferencesSchema>;
