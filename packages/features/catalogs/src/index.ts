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
        profile: players.profile,
        username: users.username,
        osuId: users.osuId,
        avatarUrl: users.avatarUrl,
        countryCode: users.countryCode,
      }).from(players)
        .innerJoin(users, eq(players.user_id, users.id))
        .where(inArray(players.id, ids));
    }
    const table = tables[resource];
    return this.db.select().from(table).where(inArray(table.id, ids));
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
        discordId: users.discordId,
        avatarUrl: users.avatarUrl,
        countryCode: users.countryCode,
      }).from(users).where(or(
        ilike(users.username, pattern),
        eq(users.osuId, qTrim),
        sql`coalesce(${users.osuId}, '') ilike ${pattern}`,
        sql`coalesce(${users.discordId}, '') ilike ${pattern}`,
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
    return this.db.select().from(table).where(or(...conditions)).limit(50);
  }
}
