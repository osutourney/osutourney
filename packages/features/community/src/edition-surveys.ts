/**
 * When an edition ends, asks its players and staff once for a review of it. An edition is marked
 * before anything is sent and a user is recorded before their message: a retry never asks twice.
 */
import { resolveEditionModules } from '@osutourney/contracts/edition-modules';
import {
  editions, editionSurveys, follows, matches, players, staffMembers, surveyInvites, teams, tournaments, users, type DbPair,
} from '@osutourney/database';
import { and, eq, inArray, isNotNull, notExists, or, sql } from 'drizzle-orm';

export type SurveyEdition = {
  id: number;
  name: string;
  tournamentId: number;
  tournamentName: string;
  tournamentSettings: unknown;
};

export type SendSurvey = (edition: SurveyEdition, discordId: string, userId: number) => Promise<void>;

export async function sendEditionSurveys(db: DbPair, send: SendSurvey): Promise<{ editions: number; invites: number }> {
  const ended = await db.dbWrite.select({
    id: editions.id, name: editions.name, settings: editions.settings,
    tournamentId: tournaments.id, tournamentName: tournaments.name,
    tournamentSettings: tournaments.settings, active: tournaments.active,
  }).from(editions)
    .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
    .where(and(
      eq(editions.status, 'completed'),
      notExists(db.dbWrite.select({ one: sql`1` }).from(editionSurveys).where(eq(editionSurveys.edition_id, editions.id))),
    ))
    .limit(10);

  let invites = 0;
  let surveyed = 0;
  for (const edition of ended) {
    const [claimed] = await db.dbWrite.insert(editionSurveys).values({ edition_id: edition.id })
      .onConflictDoNothing().returning({ id: editionSurveys.id });
    const open = resolveEditionModules({
      settings: edition.settings, tournament: { settings: edition.tournamentSettings },
    }).community;
    if (!claimed || !edition.active || !open) continue;
    surveyed += 1;
    for (const person of await participants(db, edition.id)) {
      const [invite] = await db.dbWrite.insert(surveyInvites).values({ edition_id: edition.id, user_id: person.id })
        .onConflictDoNothing().returning({ id: surveyInvites.id });
      if (!invite) continue;
      try {
        await send(edition, person.discordId, person.id);
        invites += 1;
      } catch (error) {
        // One unreachable person must not stop the rest.
        console.warn(JSON.stringify({
          service: 'community', level: 'warn', message: 'survey invite failed',
          edition_id: edition.id, user_id: person.id, error: error instanceof Error ? error.message : String(error),
        }));
      }
    }
  }
  return { editions: surveyed, invites };
}

/** Players who were in a team, active staff and those who followed. */
async function participants(db: DbPair, editionId: number) {
  const [played, staff] = await Promise.all([
    db.dbRead.select({ id: players.user_id }).from(players)
      .where(and(eq(players.edition_id, editionId), isNotNull(players.team_id))),
    db.dbRead.select({ id: staffMembers.user_id }).from(staffMembers)
      .where(and(eq(staffMembers.edition_id, editionId), eq(staffMembers.active, true))),
  ]);
  // Spectators count when they followed a team, a player or a match of this edition.
  const followers = await db.dbRead.select({ id: follows.user_id }).from(follows).where(or(
    and(eq(follows.targetType, 'team'), inArray(follows.target_id,
      db.dbRead.select({ id: teams.id }).from(teams).where(eq(teams.edition_id, editionId)))),
    and(eq(follows.targetType, 'match'), inArray(follows.target_id,
      db.dbRead.select({ id: matches.id }).from(matches).where(eq(matches.edition_id, editionId)))),
    and(eq(follows.targetType, 'player'), inArray(follows.target_id,
      db.dbRead.select({ id: players.user_id }).from(players).where(eq(players.edition_id, editionId)))),
  ));
  const ids = [...new Set([...played, ...staff, ...followers].flatMap((row) => (row.id == null ? [] : [row.id])))];
  if (!ids.length) return [];
  const rows = await db.dbRead.select({ id: users.id, discordId: users.discordId }).from(users)
    .where(inArray(users.id, ids));
  return rows.flatMap((row) => (row.discordId ? [{ id: row.id, discordId: row.discordId }] : []));
}
