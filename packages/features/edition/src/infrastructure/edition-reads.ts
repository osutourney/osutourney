import { editions, tournaments, type Database } from '@osutourney/database';
import { asc, desc, eq, inArray } from 'drizzle-orm';

export async function readEditionGuildId(db: Database, editionId: number): Promise<string | null> {
  const [row] = await db
    .select({ guild_id: tournaments.guild_id })
    .from(editions)
    .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
    .where(eq(editions.id, editionId))
    .limit(1);
  return row?.guild_id ? String(row.guild_id) : null;
}

/** The edition with what it inherits from its tournament: settings and Discord guild. */
export async function readEditionWithTournament(db: Database, editionId: number) {
  const [row] = await db
    .select({
      edition: editions,
      tournamentSettings: tournaments.settings,
      tournamentShortName: tournaments.shortName,
      guildId: tournaments.guild_id,
    })
    .from(editions)
    .innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
    .where(eq(editions.id, editionId))
    .limit(1);
  return row;
}

export async function listTournamentEditionIds(db: Database, tournamentId: number): Promise<number[]> {
  const rows = await db.select({ id: editions.id }).from(editions).where(eq(editions.tournament_id, tournamentId));
  return rows.map((row) => row.id);
}

export async function readLatestEditionId(db: Database, tournamentId: number): Promise<number | undefined> {
  const [row] = await db.select({ id: editions.id })
    .from(editions)
    .where(eq(editions.tournament_id, tournamentId))
    .orderBy(desc(editions.index))
    .limit(1);
  return row?.id;
}

export async function listEditionGamemodes(db: Database, editionIds: number[]): Promise<Map<number, string>> {
  if (!editionIds.length) return new Map();
  const rows = await db.select({ id: editions.id, gamemode: editions.gamemode }).from(editions)
    .where(inArray(editions.id, editionIds));
  return new Map(rows.map((row) => [row.id, row.gamemode]));
}

export function listEditionNames(db: Database, tournamentIds: number[]) {
  if (!tournamentIds.length) return Promise.resolve([]);
  return db.select({ id: editions.id, name: editions.name, tournament_id: editions.tournament_id }).from(editions)
    .where(inArray(editions.tournament_id, tournamentIds));
}

export function listEditionsById(db: Database, editionIds: number[]) {
  if (!editionIds.length) return Promise.resolve([]);
  return db.select().from(editions).where(inArray(editions.id, editionIds));
}

/** Newest first. */
export function listTournamentEditions(db: Database, tournamentId: number) {
  return db.select().from(editions).where(eq(editions.tournament_id, tournamentId)).orderBy(desc(editions.index));
}

export async function listCompletedEditionIds(db: Database): Promise<number[]> {
  const rows = await db.select({ id: editions.id }).from(editions).where(eq(editions.status, 'completed'))
    .orderBy(asc(editions.id));
  return rows.map((row) => row.id);
}
