import {
  beatmaps, bracketNodes, brackets, divisions, editions, lobbies, mappools, matches, matchScores, phases, rounds,
  type Database,
} from '@osutourney/database';
import { and, asc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';

export async function listBracketsByDivisions(db: Database, divisionIds: number[]) {
  if (!divisionIds.length) return [];
  return db.select().from(brackets)
    .where(inArray(brackets.division_id, divisionIds))
    .orderBy(asc(brackets.createdAt));
}

export async function listNodesOfBrackets(db: Database, bracketIds: number[]) {
  if (!bracketIds.length) return [];
  return db.select().from(bracketNodes)
    .where(inArray(bracketNodes.bracket_id, bracketIds))
    .orderBy(asc(bracketNodes.index));
}

export async function listBracketNodesByIds(db: Database, ids: number[]) {
  if (!ids.length) return [];
  return db.select().from(bracketNodes).where(inArray(bracketNodes.id, ids));
}

export async function listRoundsByIds(db: Database, ids: number[]) {
  if (!ids.length) return [];
  return db.select().from(rounds).where(inArray(rounds.id, ids));
}

/** Edition of a round through its division. */
export async function readDivisionRoundEditionId(db: Database, roundId: number): Promise<number | null> {
  const [row] = await db.select({ edition_id: divisions.edition_id })
    .from(rounds)
    .innerJoin(divisions, eq(rounds.division_id, divisions.id))
    .where(eq(rounds.id, roundId))
    .limit(1);
  return row?.edition_id ?? null;
}

/** Edition of a round whether it hangs from a division (V1) or a legacy phase. */
export async function readRoundEditionId(db: Database, roundId: number): Promise<number | null> {
  const [row] = await db.select({ edition_id: sql<number | null>`coalesce(${divisions.edition_id}, ${phases.edition_id})`.mapWith(Number) })
    .from(rounds)
    .leftJoin(divisions, eq(rounds.division_id, divisions.id))
    .leftJoin(phases, eq(rounds.phase_id, phases.id))
    .where(eq(rounds.id, roundId))
    .limit(1);
  return row?.edition_id ?? null;
}

export function listTeamMatches(db: Database, editionId: number, teamId: number) {
  return db.select().from(matches).where(and(
    eq(matches.edition_id, editionId), or(eq(matches.home_team_id, teamId), eq(matches.away_team_id, teamId)),
  ));
}

/** Map scores of a match with their slot, for the public pages. */
export function listMatchGameScores(db: Database, matchId: number) {
  return db.select({
    index: matchScores.index,
    team_id: matchScores.team_id,
    score: matchScores.score,
    won: matchScores.won,
    slot: beatmaps.slot,
    // The cover would give away a map whose pool is not published.
    metadata: sql<unknown>`case when ${mappools.published} then ${beatmaps.metadata} end`,
  }).from(matchScores)
    .leftJoin(beatmaps, eq(beatmaps.id, matchScores.beatmap_id))
    .leftJoin(mappools, eq(mappools.id, beatmaps.mappool_id))
    .where(eq(matchScores.match_id, matchId));
}

/** Scheduled lobbies starting within a window, with the settings that decide their IRC warmup. */
export function listScheduledLobbiesBetween(db: Database, from: Date, to: Date) {
  return db.select({
    lobbyId: lobbies.id,
    editionId: lobbies.edition_id,
    scheduledAt: lobbies.scheduledAt,
    editionSettings: editions.settings,
    lobbySettings: lobbies.settings,
  }).from(lobbies)
    .innerJoin(editions, eq(editions.id, lobbies.edition_id))
    .where(and(
      eq(lobbies.status, 'scheduled'),
      gte(lobbies.scheduledAt, from),
      lte(lobbies.scheduledAt, to),
    ));
}
