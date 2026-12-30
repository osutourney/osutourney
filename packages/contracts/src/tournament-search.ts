import { z } from 'zod';
import { idSchema } from './ids.js';

/** Public entity id (numeric bigint PK). */
export const publicIdRefSchema = idSchema;
export const tournamentCardsBodySchema = z.object({
  tournament_ids: z.array(publicIdRefSchema).default([]),
  edition_ids: z.array(publicIdRefSchema).default([]),
}).refine((v) => v.tournament_ids.length + v.edition_ids.length > 0, {
  message: 'tournament_ids or edition_ids required',
}).refine((v) => v.tournament_ids.length + v.edition_ids.length <= 80, {
  message: 'max 80 ids per request',
});
export const searchTournamentsBodySchema = z.object({
  page: z.number().int().positive().default(1),
  limit: z.number().int().positive().max(200).default(20),
  guild_id: z.string().min(1).max(32).optional(),
  name: z.string().min(1).max(128).optional(),
  teamSize: z.string().min(1).max(16).optional(),
  country: z.string().min(1).max(8).optional(),
  timezone: z.string().min(1).max(64).optional(),
  gamemode: z.string().min(1).max(32).optional(),
  rank: z.string().min(1).max(16).optional(),
});
export const exportFormatSchema = z.enum(['csv', 'json']).default('csv');
export const exportStatsKindSchema = z.enum(['players', 'teams']);
