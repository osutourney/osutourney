export const catalogResources = [
  'tournaments', 'editions', 'divisions', 'teams', 'players', 'users', 'staff-members', 'rounds',
  'mappools', 'beatmaps', 'brackets', 'lobbies', 'matches', 'schedule-requests',
] as const;
export type CatalogResource = typeof catalogResources[number];

export function isCatalogResource(value: string): value is CatalogResource {
  return catalogResources.includes(value as CatalogResource);
}

/** Resources that describe public site entities; everything else is staff-only data. */
const PUBLIC_RESOURCES: ReadonlySet<CatalogResource> = new Set([
  'tournaments', 'editions', 'divisions', 'teams', 'players', 'users',
]);

export function isPublicCatalogResource(resource: CatalogResource): boolean {
  return PUBLIC_RESOURCES.has(resource);
}

/**
 * Only these columns ever leave the catalog: names, ids and display data. Settings, rules,
 * metadata, profiles, permissions, payloads, timezones and Discord ids stay server-side.
 */
const CATALOG_FIELDS: ReadonlySet<string> = new Set([
  'id', 'name', 'shortName', 'slug', 'username', 'label', 'title', 'index', 'status', 'type', 'state',
  'published', 'active', 'color', 'logoUrl', 'avatarUrl', 'countryCode', 'country', 'osuId', 'rank',
  'badge', 'seed', 'slot', 'osuBeatmapId', 'artist', 'difficulty', 'mapper', 'mods', 'roles', 'gamemode',
  'bestOf', 'teamSize', 'scheduledAt', 'startsAt', 'endsAt', 'startedAt', 'endedAt', 'publishedAt', 'externalId',
  'edition_id', 'tournament_id', 'division_id', 'phase_id', 'round_id', 'mappool_id', 'team_id', 'user_id',
  'lobby_id', 'bracket_node_id', 'home_team_id', 'away_team_id', 'winner_team_id', 'captain_id', 'guild_id',
]);

export function toCatalogItem<T extends Record<string, unknown>>(row: T): Partial<T> {
  return Object.fromEntries(Object.entries(row).filter(([key]) => CATALOG_FIELDS.has(key))) as Partial<T>;
}

export function filterCatalogRows<T extends { id: number }>(rows: T[], ids: number[]): T[] {
  const wanted = new Set(ids);
  return rows.filter((row) => wanted.has(row.id));
}
