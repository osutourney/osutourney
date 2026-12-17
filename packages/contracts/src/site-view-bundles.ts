import { z } from 'zod';
import { idSchema } from './ids.js';

/** Curated public site sources for the edition portal home / embeds. */
export const portalBundleSourceSchema = z.enum([
  'rounds',
  'matches',
  'teams',
  'staff',
  'ladder',
  'mappools',
  'lobbies',
]);
export type PortalBundleSource = z.infer<typeof portalBundleSourceSchema>;

export const PORTAL_BUNDLE_SOURCES = portalBundleSourceSchema.options;

/** Default sources when the client omits `?sources=`. */
export const DEFAULT_PORTAL_BUNDLE_SOURCES: PortalBundleSource[] = [
  'rounds',
  'matches',
  'teams',
  'staff',
  'ladder',
  'mappools',
  'lobbies',
];

export function parsePortalBundleSources(raw: string | undefined | null): PortalBundleSource[] {
  if (raw == null || String(raw).trim() === '') return [...DEFAULT_PORTAL_BUNDLE_SOURCES];
  const parts = String(raw)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const parsed = parts
    .map((part) => portalBundleSourceSchema.safeParse(part))
    .filter((result) => result.success)
    .map((result) => result.data);
  return parsed.length ? [...new Set(parsed)] : [...DEFAULT_PORTAL_BUNDLE_SOURCES];
}

export const portalBundleQuerySchema = z.object({
  sources: z.string().optional(),
  divisionId: idSchema.optional(),
});
export type PortalBundleQuery = z.infer<typeof portalBundleQuerySchema>;

/**
 * View REST response for the public portal. Resource slices match the existing
 * per-resource site list shapes; `mappools` always embeds beatmap rows when present
 * so clients avoid N+1 `GET …/mappools/:id/beatmaps`.
 */
export const portalBundleResponseSchema = z.object({
  edition_id: idSchema,
  sources: z.array(portalBundleSourceSchema),
  rounds: z.array(z.unknown()).optional(),
  matches: z.array(z.unknown()).optional(),
  teams: z.array(z.unknown()).optional(),
  staff: z.array(z.unknown()).optional(),
  ladderBoard: z.unknown().optional(),
  mappools: z.array(z.unknown()).optional(),
  lobbies: z.array(z.unknown()).optional(),
});
export type PortalBundleResponse = z.infer<typeof portalBundleResponseSchema>;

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
