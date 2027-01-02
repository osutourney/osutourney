/** Request bodies of endpoints that have no richer schema of their own. */
import { z } from 'zod';
import { idSchema } from './ids.js';

export const catalogByIdsSchema = z.object({ ids: z.array(z.number().int().safe()) });
export const catalogSearchSchema = z.object({ q: z.string(), limit: z.number().int().positive().optional() });

/** Commands the autoreferee accepts; each carries its own extra fields. */
export const refereeDispatchTypeSchema = z.enum([
  'chat', 'draft.protect', 'draft.ban', 'draft.pick', 'draft.undo', 'draft.edit', 'timeout.grant', 'continue',
  'warmup.yes', 'warmup.no', 'warmup.done', 'roll.choice', 'roll', 'score.apply', 'tb.yes', 'tb.no',
  'replay.yes', 'replay.no', 'start', 'referee_override_start', 'panic', 'resume', 'score.set',
]);
export const refereeDispatchActionSchema = z.object({ type: refereeDispatchTypeSchema }).passthrough();
/** Clients send the action bare or wrapped in `{ action }`. */
export const refereeDispatchBodySchema = z.union([
  z.object({ action: refereeDispatchActionSchema }).transform((body) => body.action),
  refereeDispatchActionSchema,
]);

/** A stored player, or the figures to try a policy against. */
export const evaluateEligibilitySchema = z.object({
  player_id: idSchema.optional(),
  status: z.string().nullish(),
  rank: z.number().nullish(),
  pp: z.number().nullish(),
  performance: z.number().nullish(),
});

export const applyThemeSchema = z.record(z.unknown());
export const botCommandRegistrationSchema = z.object({ guildId: z.string().optional() });
export const guildMemberSearchSchema = z.object({ query: z.string().optional() });
export const devLoginSchema = z.object({ discordId: z.string().min(1), username: z.string().optional() });
export const desktopCodeSchema = z.object({ code: z.string().trim().min(1) });
export const desktopRefreshSchema = z.object({ refreshToken: z.string().trim().min(1) });
