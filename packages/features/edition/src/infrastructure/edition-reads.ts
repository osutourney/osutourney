import type { Database } from '@osutourney/database';
import { editions, phases, sitePages, siteTemplates } from '@osutourney/database/edition';
import { asc, desc, eq, inArray, and, ne } from 'drizzle-orm';

/** Reads a tournament; the caller passes the tournament module's own reader. */
type ReadTournament = (db: Database, tournamentId: number) => Promise<
  { settings: unknown; shortName: string; main_guild_id: string | null; ownerUserId: number | null } | undefined
>;

export async function readEditionWithTournament(db: Database, editionId: number, readTournament: ReadTournament) {
  const [edition] = await db.select().from(editions).where(eq(editions.id, editionId)).limit(1);
  const tournament = edition && await readTournament(db, edition.tournament_id);
  return edition && tournament ? {
    edition,
    tournamentSettings: tournament.settings,
    tournamentShortName: tournament.shortName,
    guildId: tournament.main_guild_id,
    ownerUserId: tournament.ownerUserId,
  } : undefined;
}

export async function readEditionGuildId(db: Database, editionId: number, readTournament: ReadTournament): Promise<string | null> {
  const row = await readEditionWithTournament(db, editionId, readTournament);
  return row?.guildId ? String(row.guildId) : null;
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

/** Tournaments with at least one edition that is not a draft. */
export async function listPublicTournamentIds(db: Database): Promise<number[]> {
  const rows = await db.selectDistinct({ id: editions.tournament_id }).from(editions)
    .where(ne(editions.status, 'draft'));
  return rows.map((row) => row.id);
}

export function listDirectoryEditions(db: Database, tournamentIds: number[], includeDrafts: boolean) {
  if (!tournamentIds.length) return Promise.resolve([]);
  return db.select().from(editions).where(and(
    inArray(editions.tournament_id, tournamentIds), includeDrafts ? undefined : ne(editions.status, 'draft'),
  ));
}

export function listPhasesOfEditions(db: Database, editionIds: number[]) {
  if (!editionIds.length) return Promise.resolve([]);
  return db.select({ id: phases.id, edition_id: phases.edition_id }).from(phases)
    .where(inArray(phases.edition_id, editionIds));
}

/** Where an image URL can be written. */
export const editionImageColumns = [
  [editions, [editions.portal, editions.colors, editions.settings]],
  [sitePages, [sitePages.bbcode]],
  [siteTemplates, [siteTemplates.source]],
] satisfies Array<[unknown, unknown[]]>;

export async function readEdition(db: Database, editionId: number) {
  const [row] = await db.select().from(editions).where(eq(editions.id, editionId)).limit(1);
  return row;
}

export function listActiveEditions(db: Database) {
  return db.select().from(editions).where(eq(editions.status, 'active'));
}

export function listEditionPhases(db: Database, editionId: number) {
  return db.select().from(phases).where(eq(phases.edition_id, editionId));
}

export async function readPhase(db: Database, phaseId: number) {
  const [row] = await db.select().from(phases).where(eq(phases.id, phaseId)).limit(1);
  return row;
}

/** Newest first. */
export function listEditionsOfTournamentIds(db: Database, tournamentIds: number[]) {
  if (!tournamentIds.length) return Promise.resolve([]);
  return db.select().from(editions).where(inArray(editions.tournament_id, tournamentIds)).orderBy(desc(editions.index));
}

/** Editions whose entries can still be placed in a division. */
export async function listOpenEditionIds(db: Database): Promise<number[]> {
  const rows = await db.select({ id: editions.id }).from(editions)
    .where(inArray(editions.status, ['registration', 'screening', 'assignment', 'active']));
  return rows.map((row) => row.id);
}
