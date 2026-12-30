import type { Database } from '@osutourney/database';
import { bracketNodes, brackets, lobbies, matches, matchScores, rounds } from '@osutourney/database/competition';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { CompetitionStore } from '../domain/competition-store.js';
import { byPhaseThenIndex, editionRoundScope, osuPlayers, type CompetitionSources } from './sources.js';
import { syncNodeTeams } from './node-teams.js';
import { mergingSettings } from './writes.js';

export function createCompetitionStore(db: Database, sources: CompetitionSources): CompetitionStore {
  return {
    withDivisionLock: <T>(divisionId: number, work: (store: CompetitionStore) => Promise<T>) =>
      db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('division-rounds'), ${divisionId}::int)`);
        return work(createCompetitionStore(tx as unknown as Database, sources));
      }),
    async findEdition(id) {
      return await sources.edition(db, id) ?? null;
    },
    listActiveEditions: () => sources.activeEditions(db),
    findGuildId: (editionId) => sources.guildId(db, editionId),

    async findPhaseEditionId(phaseId) {
      return (await sources.phase(db, phaseId))?.edition_id ?? null;
    },

    async findDivision(id) {
      return await sources.division(db, id) ?? null;
    },
    listDivisions: (editionId) => sources.divisions(db, editionId),

    async findRound(id) {
      const [round] = await db.select().from(rounds).where(eq(rounds.id, id)).limit(1);
      if (!round) return null;
      const division = round.division_id ? await sources.division(db, round.division_id) : undefined;
      const phase = round.phase_id ? await sources.phase(db, round.phase_id) : undefined;
      return { round, divisionEditionId: division?.edition_id ?? null, phaseEditionId: phase?.edition_id ?? null };
    },
    async listEditionRounds(editionId, order) {
      const scope = await editionRoundScope(db, sources, editionId);
      const rows = await db.select().from(rounds).where(scope.where);
      if (order === 'index') return rows.sort((a, b) => a.index - b.index);
      return order === 'phase' ? rows.sort(byPhaseThenIndex(scope.phaseRows)) : rows;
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
      return (await sources.roundPools(db, roundIds)).map(({ id, round_id }) => ({ id, round_id }));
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
      await db.update(lobbies).set(mergingSettings(patch)).where(eq(lobbies.id, id));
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
      await syncNodeTeams(db, nodeId, sources);
    },

    listTeams: (editionId) => sources.teams(db, editionId),
    async listRosterPlayers(editionId, teamIds, excludedStatuses) {
      if (teamIds.length === 0) return [];
      return (await sources.players(db, editionId)).filter((player) => (
        player.team_id != null && teamIds.includes(player.team_id) && !excludedStatuses.includes(player.status)
      ));
    },
    listOsuPlayers: (editionId) => osuPlayers(db, sources, editionId),
    listAvailabilities: (editionId, userIds) => sources.availabilities(db, editionId, userIds),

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
      return work(createCompetitionStore(tx as unknown as Database, sources));
    }),
  };
}
