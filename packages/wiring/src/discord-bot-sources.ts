import { readGuildEntitlement } from '@osutourney/billing';
import {
  listBracketNodesByIds, listBracketsOfStages, listEditionLobbiesByTime, listEditionMatchesByTime, listMatchesByIds,
  listRoundsOfStages, readLobby, readMatch,
} from '@osutourney/competition';
import type { Database } from '@osutourney/database';
import type { DiscordBotSources } from '@osutourney/discord-bot';
import { listEditionPhases, listEditionsOfTournamentIds, readEdition } from '@osutourney/edition';
import { listUsers, readUserByDiscordId } from '@osutourney/identity';
import { listEditionPools, readMappool } from '@osutourney/mappool';
import { readScheduleRequest } from '@osutourney/product';
import {
  listActiveStaffOfEditions, listEditionPlayersById, listEditionTeamsBySeed, listTeamsByIds, readEditionPlayer,
  readPlayer, readTeam,
} from '@osutourney/roster';
import { listDivisionRows, listGuildTournaments, readTournament } from '@osutourney/tournament';

export function discordBotSources(db: Database): DiscordBotSources {
  /** The divisions and phases of an edition, and how each one is called. */
  const stages = async (editionId: number) => {
    const [divisions, phases] = await Promise.all([listDivisionRows(db, editionId), listEditionPhases(db, editionId)]);
    const divisionNames = new Map(divisions.map((row) => [row.id, row.name]));
    const phaseNames = new Map(phases.map((row) => [row.id, row.name]));
    return {
      divisionIds: divisions.map((row) => row.id),
      phaseIds: phases.map((row) => row.id),
      scope: (row: { division_id: number | null; phase_id: number | null }) => (
        divisionNames.get(row.division_id ?? 0) ?? phaseNames.get(row.phase_id ?? 0) ?? null
      ),
    };
  };
  return {
    guildTournaments: (guildId) => listGuildTournaments(db, guildId),
    tournament: (id) => readTournament(db, id),
    async guildEditions(guildId) {
      const tournaments = await listGuildTournaments(db, guildId);
      return listEditionsOfTournamentIds(db, tournaments.map((row) => row.id));
    },
    edition: (id) => readEdition(db, id),
    userByDiscordId: (discordId) => readUserByDiscordId(db, discordId),
    users: (ids) => listUsers(db, ids),
    entitlement: (guildId) => readGuildEntitlement(db, guildId),
    lobby: (id) => readLobby(db, id),
    editionLobbies: (editionId) => listEditionLobbiesByTime(db, editionId),
    match: (id) => readMatch(db, id),
    matches: (ids) => listMatchesByIds(db, ids),
    editionMatches: (editionId) => listEditionMatchesByTime(db, editionId),
    mappool: (id) => readMappool(db, id),
    editionPools: (editionId) => listEditionPools(db, editionId),
    async editionRounds(editionId) {
      const { divisionIds, phaseIds, scope } = await stages(editionId);
      const rows = await listRoundsOfStages(db, divisionIds, phaseIds);
      return rows.map((round) => ({ round, scope: scope(round) }));
    },
    async editionBrackets(editionId) {
      const { divisionIds, phaseIds, scope } = await stages(editionId);
      const rows = await listBracketsOfStages(db, divisionIds, phaseIds);
      return rows.map((bracket) => ({ bracket, scope: scope(bracket) }));
    },
    bracketNode: async (id) => (await listBracketNodesByIds(db, [id]))[0],
    team: (id) => readTeam(db, id),
    teams: (ids) => listTeamsByIds(db, ids),
    editionTeams: (editionId) => listEditionTeamsBySeed(db, editionId),
    player: (id) => readPlayer(db, id),
    editionPlayer: (editionId, userId) => readEditionPlayer(db, editionId, userId),
    editionPlayers: (editionId) => listEditionPlayersById(db, editionId),
    activeStaff: (editionId) => listActiveStaffOfEditions(db, [editionId]),
    scheduleRequest: (id) => readScheduleRequest(db, id),
  };
}
