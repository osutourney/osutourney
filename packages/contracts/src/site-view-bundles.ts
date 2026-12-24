import { z } from 'zod';
import { idSchema } from './ids.js';

/** Curated public site sources for the edition portal home / embeds. */
export const siteBundleSourceSchema = z.enum([
  'rounds',
  'matches',
  'teams',
  'staff',
  'ladder',
  'mappools',
  'lobbies',
]);
export type SiteBundleSource = z.infer<typeof siteBundleSourceSchema>;

export const SITE_BUNDLE_SOURCES = siteBundleSourceSchema.options;

/** Default sources when the client omits `?sources=`. */
export const DEFAULT_SITE_BUNDLE_SOURCES: SiteBundleSource[] = [
  'rounds',
  'matches',
  'teams',
  'staff',
  'ladder',
  'mappools',
  'lobbies',
];

export function parseSiteBundleSources(raw: string | undefined | null): SiteBundleSource[] {
  if (raw == null || String(raw).trim() === '') return [...DEFAULT_SITE_BUNDLE_SOURCES];
  const parts = String(raw)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const parsed = parts
    .map((part) => siteBundleSourceSchema.safeParse(part))
    .filter((result) => result.success)
    .map((result) => result.data);
  return parsed.length ? [...new Set(parsed)] : [...DEFAULT_SITE_BUNDLE_SOURCES];
}

export const siteBundleQuerySchema = z.object({
  sources: z.string().optional(),
  divisionId: idSchema.optional(),
});
export type SiteBundleQuery = z.infer<typeof siteBundleQuerySchema>;

/**
 * View REST response for the public portal. Resource slices match the existing
 * per-resource site list shapes; `mappools` always embeds beatmap rows when present
 * so clients avoid N+1 `GET …/mappools/:id/beatmaps`.
 */
export const siteBundleResponseSchema = z.object({
  edition_id: idSchema,
  sources: z.array(siteBundleSourceSchema),
  rounds: z.array(z.unknown()).optional(),
  matches: z.array(z.unknown()).optional(),
  teams: z.array(z.unknown()).optional(),
  staff: z.array(z.unknown()).optional(),
  ladderBoard: z.unknown().optional(),
  mappools: z.array(z.unknown()).optional(),
  lobbies: z.array(z.unknown()).optional(),
});
export type SiteBundleResponse = z.infer<typeof siteBundleResponseSchema>;

export const bracketsBundleQuerySchema = z.object({
  bracketId: idSchema.optional(),
});
export type BracketsBundleQuery = z.infer<typeof bracketsBundleQuerySchema>;

/** Brackets page aggregate: rounds/teams/matches + all division brackets + nodes. */
export const bracketsBundleResponseSchema = z.object({
  edition_id: idSchema,
  rounds: z.array(z.unknown()),
  teams: z.array(z.unknown()),
  matches: z.array(z.unknown()),
  brackets: z.array(z.unknown()),
  /** Nodes for every bracket in the edition (keyed by bracket id string). */
  nodesByBracketId: z.record(z.string(), z.array(z.unknown())),
  /** Ranked table of every group bracket (`GroupTable[]`). */
  groupTables: z.array(z.unknown()).default([]),
});
export type BracketsBundleResponse = z.infer<typeof bracketsBundleResponseSchema>;

export const statsBundleQuerySchema = z.object({
  round: idSchema.optional(),
});
export type StatsBundleQuery = z.infer<typeof statsBundleQuerySchema>;

/** Stats page aggregate (H2H stays a separate user-driven request). */
export const statsBundleResponseSchema = z.object({
  edition_id: idSchema,
  round_id: idSchema.nullable(),
  rounds: z.array(z.unknown()),
  overview: z.unknown(),
  leaderboard: z.unknown(),
  picks: z.unknown(),
  mvp: z.unknown(),
});
export type StatsBundleResponse = z.infer<typeof statsBundleResponseSchema>;
