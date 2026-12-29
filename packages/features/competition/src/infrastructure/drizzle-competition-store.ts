import {
  bracketNodes, brackets, divisions, editions, lobbies, mappools, matches, matchScores, phases, players,
  rounds, teams, tournaments, userAvailabilities, users, type Database,
} from '@osutourney/database';
import { and, asc, eq, inArray, isNotNull, ne, notInArray, sql } from 'drizzle-orm';
import type { CompetitionStore } from '../domain/competition-store.js';
import { roundEditionScope } from './edition-scope.js';
import { syncNodeTeams } from './node-teams.js';

export function createCompetitionStore(db: Database): CompetitionStore {
  const editionRounds = (editionId: number) => db.select({ round: rounds })
    .from(rounds)
    .leftJoin(phases, eq(rounds.phase_id, phases.id))
    .leftJoin(divisions, eq(rounds.division_id, divisions.id))
    .where(roundEditionScope(editionId));

  return {
    withDivisionLock: <T>(divisionId: number, work: (store: CompetitionStore) => Promise<T>) =>
      db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('division-rounds'), ${divisionId}::int)`);
        return work(createCompetitionStore(tx as unknown as Database));
      }),
    async findEdition(id) {
      const [row] = await db.select().from(editions).where(eq(editions.id, id)).limit(1);
      return row ?? null;
    },
    listActiveEditions: () => db.select().from(editions).where(eq(editions.status, 'active')),
    async findGuildId(editionId) {
      const [row] = await db.select({ guild_id: tournaments.guild_id })
        .from(editions)
        .innerJoin(tournaments, eq(tournaments.id, editions.tournament_id))
        .where(eq(editions.id, editionId))
        .limit(1);
      return row?.guild_id ?? null;
    },

    async findPhaseEditionId(phaseId) {
      const [row] = await db.select({ edition_id: phases.edition_id }).from(phases).where(eq(phases.id, phaseId)).limit(1);
      return row?.edition_id ?? null;
    },

    async findDivision(id) {
      const [row] = await db.select().from(divisions).where(eq(divisions.id, id)).limit(1);
      return row ?? null;
    },
    listDivisions: (editionId) => db.select().from(divisions)
      .where(eq(divisions.edition_id, editionId)).orderBy(asc(divisions.id)),

    async findRound(id) {
      const [row] = await db.select({
        round: rounds, divisionEditionId: divisions.edition_id, phaseEditionId: phases.edition_id,
      }).from(rounds)
        .leftJoin(phases, eq(rounds.phase_id, phases.id))
        .leftJoin(divisions, eq(rounds.division_id, divisions.id))
        .where(eq(rounds.id, id)).limit(1);
      return row ?? null;
    },
    async listEditionRounds(editionId, order) {
      const query = editionRounds(editionId);
      const rows = await (order === 'index' ? query.orderBy(asc(rounds.index))
        : order === 'phase' ? query.orderBy(asc(phases.index), asc(rounds.index))
          : query);
      return rows.map((row) => row.round);
    },
    listDivisionRounds: (divisionId) => db.select().from(rounds)
      .where(eq(rounds.division_id, divisionId)).orderBy(asc(rounds.index)),
    async listRounds(ids) {
      return ids.length === 0 ? [] : db.select().from(rounds).where(inArray(rounds.id, ids));
    },
    async insertRound(round) {
      await db.insert(rounds).values(round);
    },
    async updateRound(id, patch) {
      await db.update(rounds).set(patch).where(eq(rounds.id, id));
    },
    async mergeRoundSettings(id, values) {
      await db.update(rounds).set({
        settings: sql`coalesce(${rounds.settings}, '{}'::jsonb) || ${JSON.stringify(values)}::jsonb`,
        updatedAt: new Date(),
      }).where(eq(rounds.id, id));
    },
    async deleteRound(id) {
      await db.delete(rounds).where(eq(rounds.id, id));
    },
    async listRoundPools(roundIds) {
      if (roundIds.length === 0) return [];
      return db.select({ id: mappools.id, round_id: mappools.round_id }).from(mappools)
        .where(and(isNotNull(mappools.round_id), inArray(mappools.round_id, roundIds)));
    },

    async findBracket(id) {
      const [row] = await db.select().from(brackets).where(eq(brackets.id, id)).limit(1);
      return row ?? null;
    },
    async findBracketByName(scope, name) {
      const [row] = await db.select().from(brackets).where(and(
        'division_id' in scope ? eq(brackets.division_id, scope.division_id) : eq(brackets.phase_id, scope.phase_id),
        eq(brackets.name, name),
      )).limit(1);
      return row ?? null;
    },
    listDivisionBrackets: (divisionId) => db.select().from(brackets)
      .where(eq(brackets.division_id, divisionId)).orderBy(asc(brackets.id)),
    async insertBracket(bracket) {
      const [row] = await db.insert(brackets).values(bracket).returning();
      return row ?? null;
    },
    async updateBracket(id, patch) {
      await db.update(brackets).set(patch).where(eq(brackets.id, id));
    },
    async deleteBracket(id) {
      await db.delete(brackets).where(eq(brackets.id, id));
    },

    async findNode(id) {
      const [row] = await db.select().from(bracketNodes).where(eq(bracketNodes.id, id)).limit(1);
      return row ?? null;
    },
    async listNodes(bracketIds) {
      if (bracketIds.length === 0) return [];
      return db.select().from(bracketNodes)
        .where(inArray(bracketNodes.bracket_id, bracketIds)).orderBy(asc(bracketNodes.index));
    },
    async listNodesByIds(ids) {
      return ids.length === 0 ? [] : db.select().from(bracketNodes).where(inArray(bracketNodes.id, ids));
    },
    listRoundBrackets: (roundId) => db.select({ bracket_id: bracketNodes.bracket_id, type: brackets.type })
      .from(bracketNodes)
      .innerJoin(brackets, eq(brackets.id, bracketNodes.bracket_id))
      .where(eq(bracketNodes.round_id, roundId)),
    async insertNodes(nodes) {
      return nodes.length === 0 ? [] : db.insert(bracketNodes).values(nodes).returning();
    },
    async updateNode(id, patch) {
      await db.update(bracketNodes).set(patch).where(eq(bracketNodes.id, id));
    },

    listEditionLobbies: (editionId) => db.select().from(lobbies).where(eq(lobbies.edition_id, editionId)),
    async listLobbiesOfRounds(roundIds) {
      return roundIds.length === 0 ? [] : db.select().from(lobbies).where(inArray(lobbies.round_id, roundIds));
    },
    async listLobbies(ids) {
      return ids.length === 0 ? [] : db.select().from(lobbies).where(inArray(lobbies.id, ids));
    },
    listOpenRoundLobbies: (roundId) => db.select().from(lobbies)
      .where(and(eq(lobbies.round_id, roundId), ne(lobbies.status, 'closed')))
      .orderBy(asc(lobbies.createdAt)),
    async insertLobby(lobby) {
      const [row] = await db.insert(lobbies).values(lobby).returning();
      return row ?? null;
    },
    async updateLobby(id, patch) {
      await db.update(lobbies).set(patch).where(eq(lobbies.id, id));
    },
    async deleteLobbies(ids) {
      if (ids.length > 0) await db.delete(lobbies).where(inArray(lobbies.id, ids));
    },

    async findMatch(id) {
      const [row] = await db.select().from(matches).where(eq(matches.id, id)).limit(1);
      return row ?? null;
    },
    listRoundMatches: (roundId) => db.select().from(matches).where(eq(matches.round_id, roundId)),
    async listNodeMatches(nodeIds) {
      return nodeIds.length === 0 ? [] : db.select().from(matches).where(inArray(matches.bracket_node_id, nodeIds));
    },
    async insertMatch(match) {
      await db.insert(matches).values(match);
    },
    async updateMatchesOfLobby(lobbyId, patch) {
      await db.update(matches).set(patch).where(eq(matches.lobby_id, lobbyId));
    },
    async deleteNodeMatches(nodeIds) {
      if (nodeIds.length > 0) await db.delete(matches).where(inArray(matches.bracket_node_id, nodeIds));
    },
    async syncNodeTeams(nodeId) {
      await syncNodeTeams(db, nodeId);
    },

    listTeams: (editionId) => db.select().from(teams).where(eq(teams.edition_id, editionId)),
    async listRosterPlayers(editionId, teamIds, excludedStatuses) {
      if (teamIds.length === 0) return [];
      return db.select().from(players).where(and(
        eq(players.edition_id, editionId),
        inArray(players.team_id, teamIds),
        notInArray(players.status, excludedStatuses),
      )).orderBy(asc(players.id));
    },
    listOsuPlayers: (editionId) => db.select({ player_id: players.id, team_id: players.team_id, osu_id: users.osuId })
      .from(players).innerJoin(users, eq(players.user_id, users.id))
      .where(and(eq(players.edition_id, editionId), isNotNull(users.osuId))),
    async listAvailabilities(editionId, userIds) {
      if (userIds.length === 0) return [];
      return db.select().from(userAvailabilities).where(and(
        eq(userAvailabilities.edition_id, editionId),
        inArray(userAvailabilities.user_id, userIds),
      ));
    },

    async listScoresOfRoundLobbies(roundIds) {
      if (roundIds.length === 0) return [];
      return db.select({
        lobby_id: matches.lobby_id,
        index: matchScores.index,
        team_id: matchScores.team_id,
        score: matchScores.score,
        details: matchScores.details,
      }).from(matchScores)
        .innerJoin(matches, eq(matches.id, matchScores.match_id))
        .innerJoin(lobbies, eq(lobbies.id, matches.lobby_id))
        .where(inArray(lobbies.round_id, roundIds));
    },
    async listMatchScores(matchIds) {
      if (matchIds.length === 0) return [];
      return db.select({
        match_id: matchScores.match_id, team_id: matchScores.team_id, won: matchScores.won, details: matchScores.details,
      }).from(matchScores).where(inArray(matchScores.match_id, matchIds));
    },

    withLock: (scope, key, work) => db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${scope}), ${key}::int)`);
      return work(createCompetitionStore(tx as unknown as Database));
    }),
  };
}
