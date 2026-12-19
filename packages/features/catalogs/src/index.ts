import {
  beatmaps,
  brackets,
  divisions,
  editions,
  lobbies,
  mappools,
  matches,
  players,
  reveals,
  rounds,
  scheduleRequests,
  staffMembers,
  teams,
  tournaments,
  users,
  type Database,
} from '@osutourney/database';
import { eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';

export const catalogResources = [
  'tournaments', 'editions', 'divisions', 'teams', 'players', 'users', 'staff-members', 'rounds',
  'mappools', 'beatmaps', 'brackets', 'lobbies', 'matches', 'reveals', 'schedule-requests',
] as const;
export type CatalogResource = typeof catalogResources[number];

const tables = {
  tournaments,
  editions,
  divisions,
  teams,
  players,
  users,
  'staff-members': staffMembers,
  rounds,
  mappools,
  beatmaps,
  brackets,
  lobbies,
  matches,
  reveals,
  'schedule-requests': scheduleRequests,
} as const;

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

export class CatalogsService {
  constructor(private readonly db: Database) {}

  listResources() {
    return [...catalogResources];
  }

  async byIds(resource: CatalogResource, ids: number[]) {
    if (ids.length === 0) return [];
    if (resource === 'players') {
      return this.db.select({
        id: players.id,
        edition_id: players.edition_id,
        user_id: players.user_id,
        team_id: players.team_id,
        status: players.status,
        rank: players.rank,
        badge: players.badge,
        username: users.username,
        osuId: users.osuId,
        avatarUrl: users.avatarUrl,
        countryCode: users.countryCode,
      }).from(players)
        .innerJoin(users, eq(players.user_id, users.id))
        .where(inArray(players.id, ids));
    }
    const table = tables[resource];
    const rows = await this.db.select().from(table).where(inArray(table.id, ids));
    return rows.map((row) => toCatalogItem(row as Record<string, unknown>));
  }

  async search(resource: CatalogResource, q: string) {
    const pattern = `%${q.trim()}%`;
    if (!q.trim()) return [];

    if (resource === 'players') {
      return this.db.select({
        id: players.id,
        edition_id: players.edition_id,
        user_id: players.user_id,
        team_id: players.team_id,
        status: players.status,
        rank: players.rank,
        badge: players.badge,
        username: users.username,
        osuId: users.osuId,
        avatarUrl: users.avatarUrl,
        countryCode: users.countryCode,
      }).from(players)
        .innerJoin(users, eq(players.user_id, users.id))
        .where(or(
          ilike(users.username, pattern),
          sql`coalesce(${users.osuId}, '') ilike ${pattern}`,
          ilike(players.status, pattern),
          sql`cast(${players.rank} as text) ilike ${pattern}`,
        ))
        .limit(50);
    }

    if (resource === 'users') {
      const qTrim = q.trim();
      const rows = await this.db.select({
        id: users.id,
        username: users.username,
        osuId: users.osuId,
        avatarUrl: users.avatarUrl,
        countryCode: users.countryCode,
      }).from(users).where(or(
        ilike(users.username, pattern),
        eq(users.osuId, qTrim),
        sql`coalesce(${users.osuId}, '') ilike ${pattern}`,
      )).limit(50);
      return rows.map((row) => ({
        ...row,
        name: row.username,
        label: row.osuId ? `${row.username} (#${row.osuId})` : row.username,
      }));
    }

    const table = tables[resource];
    const conditions: SQL[] = [];
    if ('name' in table) conditions.push(sql`${table.name} ilike ${pattern}`);
    if ('shortName' in table) conditions.push(sql`${table.shortName} ilike ${pattern}`);
    if ('username' in table) conditions.push(sql`${table.username} ilike ${pattern}`);
    if ('slug' in table) conditions.push(sql`${(table as { slug: unknown }).slug} ilike ${pattern}`);
    if ('index' in table) conditions.push(sql`cast(${table.index} as text) ilike ${pattern}`);
    if ('type' in table) conditions.push(sql`${table.type} ilike ${pattern}`);
    if ('status' in table) conditions.push(sql`${table.status} ilike ${pattern}`);
    if (conditions.length === 0) return [];
    const rows = await this.db.select().from(table).where(or(...conditions)).limit(50);
    return rows.map((row) => toCatalogItem(row as Record<string, unknown>));
  }
}
