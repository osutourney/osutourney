import {
  bracketNodes, brackets, lobbies, matches, matchScores, rounds, type Database,
} from '@osutourney/database';
import { and, asc, eq, gte, inArray, lte, or } from 'drizzle-orm';
import type { CompetitionSources } from './sources.js';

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
export async function readDivisionRoundEditionId(
  db: Database, roundId: number, sources: CompetitionSources,
): Promise<number | null> {
  const [round] = await db.select({ division_id: rounds.division_id }).from(rounds).where(eq(rounds.id, roundId)).limit(1);
  if (!round?.division_id) return null;
  return (await sources.division(db, round.division_id))?.edition_id ?? null;
}

/** Edition of a round whether it hangs from a division (V1) or a legacy phase. */
export async function readRoundEditionId(
  db: Database, roundId: number, sources: CompetitionSources,
): Promise<number | null> {
  const fromDivision = await readDivisionRoundEditionId(db, roundId, sources);
  if (fromDivision != null) return fromDivision;
  const [round] = await db.select({ phase_id: rounds.phase_id }).from(rounds).where(eq(rounds.id, roundId)).limit(1);
  if (!round?.phase_id) return null;
  return (await sources.phase(db, round.phase_id))?.edition_id ?? null;
}

export function listTeamMatches(db: Database, editionId: number, teamId: number) {
  return db.select().from(matches).where(and(
    eq(matches.edition_id, editionId), or(eq(matches.home_team_id, teamId), eq(matches.away_team_id, teamId)),
  ));
}

/** Map scores of a match with their slot, for the public pages. */
export async function listMatchGameScores(db: Database, matchId: number, sources: CompetitionSources) {
  const scores = await db.select({
    index: matchScores.index, team_id: matchScores.team_id, score: matchScores.score, won: matchScores.won,
    beatmap_id: matchScores.beatmap_id,
  }).from(matchScores).where(eq(matchScores.match_id, matchId));
  const maps = await sources.beatmaps(db, scores.flatMap((row) => row.beatmap_id ?? []));
  const pools = await sources.pools(db, maps.flatMap((row) => row.mappool_id ?? []));
  return scores.map(({ beatmap_id, ...row }) => {
    const map = maps.find((candidate) => candidate.id === beatmap_id);
    const published = pools.some((pool) => pool.id === map?.mappool_id && pool.published);
    // The cover would give away a map whose pool is not published.
    return { ...row, slot: map?.slot ?? null, metadata: (published ? map?.metadata : null) as unknown };
  });
}

/** Scheduled lobbies starting within a window, with the settings that decide their IRC warmup. */
export async function listScheduledLobbiesBetween(db: Database, from: Date, to: Date, sources: CompetitionSources) {
  const rows = await db.select().from(lobbies).where(and(
    eq(lobbies.status, 'scheduled'), gte(lobbies.scheduledAt, from), lte(lobbies.scheduledAt, to),
  ));
  const editions = new Map((await sources.editions(db, [...new Set(rows.map((row) => row.edition_id))]))
    .map((row) => [row.id, row]));
  return rows.flatMap((lobby) => {
    const edition = editions.get(lobby.edition_id);
    return edition ? [{
      lobbyId: lobby.id, editionId: lobby.edition_id, scheduledAt: lobby.scheduledAt,
      editionSettings: edition.settings, lobbySettings: lobby.settings,
    }] : [];
  });
}
