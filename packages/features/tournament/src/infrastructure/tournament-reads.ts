import type { Database } from '@osutourney/database';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { and, asc, eq, inArray, isNotNull, isNull, or } from 'drizzle-orm';

export async function readTournament(db: Database, tournamentId: number) {
  const [row] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  return row;
}

export async function listTournamentNames(db: Database, ids: number[]): Promise<Map<number, string>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: tournaments.id, name: tournaments.name })
    .from(tournaments).where(inArray(tournaments.id, ids));
  return new Map(rows.map((row) => [row.id, row.name]));
}

/** Those of the ids that exist, within one guild when it is given. */
export async function findTournamentIds(db: Database, ids: number[], guildId?: string): Promise<number[]> {
  const rows = await db.select({ id: tournaments.id })
    .from(tournaments)
    .where(and(guildId === undefined ? undefined : eq(tournaments.main_guild_id, guildId), inArray(tournaments.id, ids)));
  return rows.map((row) => row.id);
}

export function listEditionDivisions(db: Database, editionId: number) {
  return db.select({
    id: divisions.id, name: divisions.name, slug: divisions.slug, color: divisions.color, settings: divisions.settings,
  }).from(divisions).where(eq(divisions.edition_id, editionId)).orderBy(asc(divisions.id));
}

export async function readDivision(db: Database, divisionId: number) {
  const [row] = await db.select().from(divisions).where(eq(divisions.id, divisionId)).limit(1);
  return row;
}

export function listActiveDivisions(db: Database, editionId: number) {
  return db.select().from(divisions).where(and(eq(divisions.edition_id, editionId), eq(divisions.active, true)));
}

export async function listGuildTournamentIds(db: Database, guildId: string): Promise<number[]> {
  const rows = await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.main_guild_id, guildId));
  return rows.map((row) => row.id);
}

export function listDivisionsById(db: Database, ids: number[]) {
  if (!ids.length) return Promise.resolve([]);
  return db.select().from(divisions).where(inArray(divisions.id, ids));
}

export function listGuildTournaments(db: Database, guildId: string) {
  return db.select().from(tournaments).where(eq(tournaments.main_guild_id, guildId));
}

export function listTournamentsById(db: Database, ids: number[]) {
  if (!ids.length) return Promise.resolve([]);
  return db.select().from(tournaments).where(inArray(tournaments.id, ids));
}

export function listDivisionsOfEditions(db: Database, editionIds: number[]) {
  if (!editionIds.length) return Promise.resolve([]);
  return db.select({ id: divisions.id, edition_id: divisions.edition_id }).from(divisions)
    .where(inArray(divisions.edition_id, editionIds));
}

/** Where an image URL can be written. */
export const tournamentImageColumns = [
  [tournaments, [tournaments.logoUrl, tournaments.description, tournaments.rules, tournaments.settings]],
  [divisions, [divisions.description, divisions.settings]],
] satisfies Array<[unknown, unknown[]]>;

export function listDivisionRows(db: Database, editionId: number) {
  return db.select().from(divisions).where(eq(divisions.edition_id, editionId)).orderBy(asc(divisions.id));
}

/**
 * Tournaments `userId` may run without being staff of them: their own, and those nobody owns that
 * work in a Discord server, for that server's admins (the caller checks which).
 */
export function listOwnedOrOwnerlessTournaments(db: Database, userId: number) {
  return db.select({ id: tournaments.id, main_guild_id: tournaments.main_guild_id, ownerUserId: tournaments.ownerUserId })
    .from(tournaments)
    .where(or(
      eq(tournaments.ownerUserId, userId),
      and(isNull(tournaments.ownerUserId), isNotNull(tournaments.main_guild_id)),
    ));
}

/** Tournaments whose server is set, with it. */
export async function listTournamentsWithGuild(db: Database): Promise<Array<{ id: number; guildId: string }>> {
  const rows = await db.select({ id: tournaments.id, guildId: tournaments.main_guild_id })
    .from(tournaments).where(isNotNull(tournaments.main_guild_id));
  return rows.flatMap((row) => (row.guildId ? [{ id: row.id, guildId: row.guildId }] : []));
}
