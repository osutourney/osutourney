import { isRoundActive } from '@osutourney/contracts/competition';
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';
import {
  streamingExportSchema, streamingSetupSchema, type StreamingExport, type StreamingSetup,
} from '@osutourney/contracts/streaming-export';
import type { Database } from '@osutourney/database';
import { lobbies, matches, matchScores, playerScores, rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { players, teams } from '@osutourney/database/roster';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { DomainError } from '@osutourney/domain-kit';
import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  buildStreamingExport, buildStreamingSetup, setupFileName, type ExportStage,
} from '../domain/streaming-export.js';

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

type RoundRow = typeof rounds.$inferSelect;
type PoolRow = typeof mappools.$inferSelect;

async function readTournamentOf(db: Database, editionId: number) {
  const [edition] = await db.select().from(editions).where(eq(editions.id, editionId));
  if (!edition) throw DomainError.notFound('Edition not found');
  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, edition.tournament_id));
  if (!tournament) throw DomainError.notFound('Tournament not found');
  return {
    edition,
    tournament: { name: tournament.name, acronym: edition.shortName?.trim() || tournament.shortName },
  };
}

/** The pool a round names, else the one that names the round. */
function roundPool(row: RoundRow, pools: PoolRow[], playedPoolId?: number) {
  const id = playedPoolId ?? (Number(record(row.settings).mappool_id) || undefined);
  return id ? pools.find((pool) => pool.id === id) : pools.find((pool) => pool.round_id === row.id);
}

/** Rounds with a draft: qualifiers have none. */
const hasDraft = (row: RoundRow) => record(row.settings).type !== 'qualifiers';

async function readStages(
  db: Database, staged: Array<{ row: RoundRow; pool: PoolRow; name: string }>, editionSettings: unknown,
): Promise<ExportStage[]> {
  if (!staged.length) return [];
  const mapRows = await db.select().from(beatmaps)
    .where(inArray(beatmaps.mappool_id, staged.map((entry) => entry.pool.id)))
    .orderBy(asc(beatmaps.slot), asc(beatmaps.index));
  const editionRules = readEditionSettings(editionSettings).match_rules;
  return staged.map(({ row, pool, name }) => ({
    roundId: row.id,
    name,
    code: typeof record(row.settings).code === 'string' ? String(record(row.settings).code) : null,
    roundSettings: row.settings,
    editionRules,
    pool: { id: pool.id, name: pool.name, maps: mapRows.filter((map) => map.mappool_id === pool.id) },
  }));
}

async function readExportTeams(db: Database, editionId: number) {
  const teamRows = await db.select().from(teams).where(eq(teams.edition_id, editionId)).orderBy(asc(teams.name));
  const rosterRows = await db.select({ teamId: players.team_id, osuId: users.osuId }).from(players)
    .innerJoin(users, eq(users.id, players.user_id))
    .where(eq(players.edition_id, editionId));
  return teamRows.map((team) => ({
    id: team.id,
    name: team.name,
    divisionId: team.division_id,
    logoUrl: team.logoUrl,
    roster: rosterRows.filter((row) => row.teamId === team.id && Number(row.osuId)).map((row) => Number(row.osuId)),
  }));
}

/**
 * Teams, players and stages of one division, with no match: the streaming client runs it.
 * Only public mappools go in.
 */
export async function exportStreamingSetup(
  db: Database, editionId: number, divisionId: number,
): Promise<{ fileName: string; setup: StreamingSetup }> {
  const { edition, tournament } = await readTournamentOf(db, editionId);
  const [division] = await db.select().from(divisions)
    .where(and(eq(divisions.id, divisionId), eq(divisions.edition_id, editionId)));
  if (!division) throw DomainError.notFound('Division not found');
  const roundRows = await db.select().from(rounds)
    .where(eq(rounds.division_id, divisionId)).orderBy(asc(rounds.index));
  const pools = await db.select().from(mappools).where(eq(mappools.edition_id, editionId));
  const staged = roundRows.filter((row) => isRoundActive(row.settings) && hasDraft(row)).flatMap((row) => {
    const pool = roundPool(row, pools);
    return pool?.published ? [{ row, pool, name: row.name }] : [];
  });
  const setup = streamingSetupSchema.parse(buildStreamingSetup({
    tournament,
    teams: (await readExportTeams(db, editionId))
      .filter((team) => team.divisionId === divisionId && team.roster.length),
    stages: await readStages(db, staged, edition.settings),
  }));
  return { fileName: setupFileName(tournament.name, edition.name, division.name), setup };
}

/** The file the streaming client imports, for one match between two teams. */
export async function exportStreamingMatch(db: Database, editionId: number, matchId: number): Promise<StreamingExport> {
  const [match] = await db.select().from(matches)
    .where(and(eq(matches.id, matchId), eq(matches.edition_id, editionId)));
  if (!match) throw DomainError.notFound('Match not found');
  const { edition, tournament } = await readTournamentOf(db, editionId);

  const [lobby] = match.lobby_id ? await db.select().from(lobbies).where(eq(lobbies.id, match.lobby_id)) : [];
  const lobbySettings = readLobbySettings(lobby?.settings);
  const roundId = match.round_id ?? lobby?.round_id;
  const [round] = roundId ? await db.select().from(rounds).where(eq(rounds.id, roundId)) : [];
  if (!round) throw DomainError.conflict('The match has no round yet');
  const leftTeamId = Number(lobbySettings.red_team_id ?? match.home_team_id) || 0;
  const rightTeamId = Number(lobbySettings.blue_team_id ?? match.away_team_id) || 0;
  if (!leftTeamId || !rightTeamId) throw DomainError.conflict('The match needs its two teams');

  const divisionId = match.division_id ?? round.division_id;
  const divisionIds = divisionId ? [divisionId] : (await db.select({ id: divisions.id }).from(divisions)
    .where(eq(divisions.edition_id, editionId))).map((row) => row.id);
  const roundRows = divisionIds.length
    ? await db.select().from(rounds).where(inArray(rounds.division_id, divisionIds)).orderBy(asc(rounds.index))
    : [round];
  const poolRows = await db.select().from(mappools).where(eq(mappools.edition_id, editionId));

  const draft = record(record(match.result).draft);
  const playedPoolId = Number(lobbySettings.mappool_id ?? draft.mappool_id) || undefined;
  const staged = roundRows
    .filter((row) => hasDraft(row) && (row.id === round.id || isRoundActive(row.settings)))
    .flatMap((row) => {
      // The match keeps the pool it was played with; other pools go out only once public.
      const pool = roundPool(row, poolRows, row.id === round.id ? playedPoolId : undefined);
      return pool && (row.id === round.id || pool.published) ? [{ row, pool, name: row.name }] : [];
    });
  const current = staged.find((entry) => entry.row.id === round.id);
  if (!current) throw DomainError.conflict('The round of the match has no mappool');
  const stages = await readStages(db, staged, edition.settings);

  const playing = [leftTeamId, rightTeamId];
  const exportTeams = (await readExportTeams(db, editionId)).filter((team) => playing.includes(team.id)
    || (team.roster.length > 0 && (!divisionId || team.divisionId === divisionId)));

  const scoreRows = await db.select().from(matchScores).where(eq(matchScores.match_id, matchId));
  const playerRows = scoreRows.length
    ? await db.select({
      matchScoreId: playerScores.match_score_id,
      osuId: users.osuId,
      username: users.username,
      score: playerScores.score,
      accuracy: playerScores.accuracy,
      combo: playerScores.combo,
      statistics: playerScores.statistics,
    }).from(playerScores)
      .innerJoin(players, eq(players.id, playerScores.player_id))
      .innerJoin(users, eq(users.id, players.user_id))
      .where(inArray(playerScores.match_score_id, scoreRows.map((row) => row.id)))
      .orderBy(asc(playerScores.id))
    : [];

  return streamingExportSchema.parse(buildStreamingExport({
    tournament,
    teams: exportTeams,
    stages,
    match: {
      id: match.id,
      status: match.status,
      roundId: round.id,
      mappoolId: current.pool.id,
      leftTeamId,
      rightTeamId,
      result: match.result,
      scores: scoreRows.map((row) => ({
        index: row.index,
        teamId: row.team_id,
        score: row.score,
        won: row.won,
        details: row.details,
        players: playerRows.filter((player) => player.matchScoreId === row.id)
          .map((player) => ({ ...player, osuId: Number(player.osuId), username: player.username ?? String(player.osuId) })),
      })),
    },
  }));
}
