import type { Database } from '@osutourney/database';
import { bracketNodes, brackets, lobbies, matches, matchScores, rounds } from '@osutourney/database/competition';
import { and, asc, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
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
    const shown = published ? map : undefined;
    return {
      ...row, beatmap_id, slot: map?.slot ?? null, metadata: (shown?.metadata ?? null) as unknown,
      title: shown?.title ?? null, artist: shown?.artist ?? null, difficulty: shown?.difficulty ?? null,
      starRating: shown?.starRatingMods ?? shown?.starRating ?? null,
    };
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

export async function readRound(db: Database, roundId: number) {
  const [row] = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
  return row;
}

/** With `lock`, the lobby is held until the transaction ends. */
export async function readLobby(db: Database, lobbyId: number, lock = false) {
  const query = db.select().from(lobbies).where(eq(lobbies.id, lobbyId)).limit(1);
  const [row] = await (lock ? query.for('update') : query);
  return row;
}

export function listEditionLobbies(db: Database, editionId: number) {
  return db.select().from(lobbies).where(eq(lobbies.edition_id, editionId));
}

export function listNodeLobbies(db: Database, editionId: number, nodeId: number) {
  return db.select().from(lobbies).where(and(
    eq(lobbies.edition_id, editionId), eq(lobbies.bracket_node_id, Number(nodeId)),
  ));
}

/** Bracket matches of an edition, in the order they are played. */
export async function listEditionNodes(db: Database, editionId: number, sources: CompetitionSources, nodeId?: number) {
  const [divisionRows, phaseRows] = await Promise.all([
    sources.divisions(db, editionId), sources.phases(db, editionId),
  ]);
  const bracketRows = await db.select({ id: brackets.id }).from(brackets).where(or(
    inArray(brackets.division_id, divisionRows.map((row) => row.id)),
    inArray(brackets.phase_id, phaseRows.map((row) => row.id)),
  ));
  if (!bracketRows.length) return [];
  const nodes = await db.select().from(bracketNodes).where(and(
    inArray(bracketNodes.bracket_id, bracketRows.map((row) => row.id)),
    nodeId == null ? undefined : eq(bracketNodes.id, nodeId),
  ));
  const roundIds = [...new Set(nodes.flatMap((node) => node.round_id ?? []))];
  const roundRows = await listRoundsByIds(db, roundIds);
  const order = new Map(roundRows.map((row) => [row.id, row.index]));
  const rank = (node: { round_id: number | null }) => order.get(node.round_id ?? 0) ?? Number.MAX_SAFE_INTEGER;
  return nodes.sort((a, b) => rank(a) - rank(b) || a.index - b.index);
}

/** Latest first. */
export function listEditionLobbiesByTime(db: Database, editionId: number) {
  return db.select().from(lobbies).where(eq(lobbies.edition_id, editionId)).orderBy(desc(lobbies.scheduledAt));
}

export async function readMatch(db: Database, matchId: number) {
  const [row] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  return row;
}

export function listMatchesByIds(db: Database, ids: number[]) {
  if (!ids.length) return Promise.resolve([]);
  return db.select().from(matches).where(inArray(matches.id, ids));
}

/** In the order they are played. */
export function listEditionMatchesByTime(db: Database, editionId: number) {
  return db.select().from(matches).where(eq(matches.edition_id, editionId)).orderBy(asc(matches.scheduledAt));
}

/** Rounds hang from a division or from a phase. */
export function listRoundsOfStages(db: Database, divisionIds: number[], phaseIds: number[]) {
  if (!divisionIds.length && !phaseIds.length) return Promise.resolve([]);
  return db.select().from(rounds)
    .where(or(inArray(rounds.division_id, divisionIds), inArray(rounds.phase_id, phaseIds)))
    .orderBy(asc(rounds.index));
}

export function listBracketsOfStages(db: Database, divisionIds: number[], phaseIds: number[]) {
  if (!divisionIds.length && !phaseIds.length) return Promise.resolve([]);
  return db.select().from(brackets)
    .where(or(inArray(brackets.division_id, divisionIds), inArray(brackets.phase_id, phaseIds)))
    .orderBy(asc(brackets.id));
}
