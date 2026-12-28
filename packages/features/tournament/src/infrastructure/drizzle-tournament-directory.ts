import {
  divisions, editions, matches, phases, players, rounds, staffMembers, teams, tournaments, users, type Database,
} from '@osutourney/database';
import { and, asc, count, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import type { TournamentDirectoryReader } from '../domain/tournament-directory.js';

/** Public directory only lists tournaments that have at least one non-draft edition. */
const HAS_PUBLIC_EDITION = sql`exists (
  select 1 from editions e
  where e.tournament_id = ${tournaments.id} and e.status <> 'draft'
)`;

const COUNTED = { players, teams, matches };

export function createTournamentDirectoryReader(db: Database): TournamentDirectoryReader {
  return {
    listPublicTournaments(filter) {
      const filters = [eq(tournaments.active, true), HAS_PUBLIC_EDITION];
      if (filter.guild_id) filters.push(eq(tournaments.guild_id, filter.guild_id));
      if (filter.name) filters.push(ilike(tournaments.name, `%${filter.name}%`));
      return db.select().from(tournaments).where(and(...filters)).orderBy(asc(tournaments.name));
    },
    async listTournaments(ids) {
      return ids.length === 0 ? [] : db.select().from(tournaments).where(inArray(tournaments.id, ids));
    },
    async listEditions(tournamentIds, options) {
      if (tournamentIds.length === 0) return [];
      return db.select().from(editions).where(and(
        inArray(editions.tournament_id, tournamentIds),
        options.includeDrafts ? undefined : sql`${editions.status} <> 'draft'`,
      ));
    },
    async listEditionOwners(editionIds) {
      if (editionIds.length === 0) return [];
      return db.select({ id: editions.id, tournament_id: editions.tournament_id }).from(editions)
        .where(inArray(editions.id, editionIds));
    },
    async countByEdition(kind, editionIds) {
      if (editionIds.length === 0) return new Map();
      const table = COUNTED[kind];
      const rows = await db.select({ edition_id: table.edition_id, total: count() }).from(table)
        .where(inArray(table.edition_id, editionIds)).groupBy(table.edition_id);
      return new Map(rows.map((row) => [Number(row.edition_id), Number(row.total)]));
    },
    async listEditionRounds(editionIds) {
      if (editionIds.length === 0) return [];
      return db.select({
        edition_id: sql<number>`coalesce(${divisions.edition_id}, ${phases.edition_id})`.mapWith(Number),
        name: rounds.name,
        settings: rounds.settings,
      }).from(rounds)
        .leftJoin(phases, eq(phases.id, rounds.phase_id))
        .leftJoin(divisions, eq(divisions.id, rounds.division_id))
        .where(or(inArray(divisions.edition_id, editionIds), inArray(phases.edition_id, editionIds)))
        .orderBy(asc(rounds.index));
    },
    async listActiveStaff(editionIds) {
      if (editionIds.length === 0) return [];
      return db.select({
        edition_id: staffMembers.edition_id,
        user_id: staffMembers.user_id,
        roles: staffMembers.roles,
        username: users.username,
        avatarUrl: users.avatarUrl,
      }).from(staffMembers)
        .innerJoin(users, eq(users.id, staffMembers.user_id))
        .where(and(inArray(staffMembers.edition_id, editionIds), eq(staffMembers.active, true)));
    },
    listStaffInvolvement: (userId) => db
      .select({ edition_id: staffMembers.edition_id, roles: staffMembers.roles })
      .from(staffMembers)
      .where(and(eq(staffMembers.user_id, userId), eq(staffMembers.active, true))),
    listPlayerInvolvement: (userId) => db
      .select({ edition_id: players.edition_id })
      .from(players)
      .where(eq(players.user_id, userId)),
  };
}
