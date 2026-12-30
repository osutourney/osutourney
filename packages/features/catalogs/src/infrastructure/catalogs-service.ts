import type { Database } from '@osutourney/database';
import { brackets, lobbies, matches, rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { scheduleRequests } from '@osutourney/database/product';
import { players, staffMembers, teams } from '@osutourney/database/roster';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';

import { catalogResources, toCatalogItem, type CatalogResource } from '../domain/resources.js';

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
  'schedule-requests': scheduleRequests,
} as const;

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
