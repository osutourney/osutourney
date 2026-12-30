import { readTournament } from '@osutourney/tournament';
import { countMatchesByEdition, matchActivityByEdition, listDivisionBracketData, listRoundsUnder } from '@osutourney/competition';
import type { Database } from '@osutourney/database';
import {
  listDirectoryEditions, listEditionsById, listPhasesOfEditions, listPublicTournamentIds,
  readEditionWithTournament, transitionEditionStatus,
} from '@osutourney/edition';
import { listUserProfiles } from '@osutourney/identity';
import {
  countByEdition, countInDivision, countPendingAppeals, isDivisionTeam, listActiveStaffOfEditions,
  listEditionPlayerRows, listEditionScreeningStates, listEditionTeamRows, listPlayerInvolvement,
  listPlayersOfTeams, listStaffInvolvement, listUserTeams, updatePlayer, updatePlayersOfTeam, updateTeam,
} from '@osutourney/roster';
import {
  createDivisionAssignmentRepository, createDivisionRepository, createTournamentDirectoryReader,
  listDivisionsOfEditions, listTournamentsById, type AssignmentSources, type DirectorySources, type MyTeamsReader,
} from '@osutourney/tournament';

/** Tournament's questions about other modules, answered by the ones that own the data. */
function directorySources(db: Database): DirectorySources {
  return {
    listPublicTournamentIds: () => listPublicTournamentIds(db),
    listEditions: (tournamentIds, options) => listDirectoryEditions(db, tournamentIds, options.includeDrafts),
    listEditionOwners: (editionIds) => listEditionsById(db, editionIds),
    countByEdition: (kind, editionIds) => (kind === 'matches'
      ? countMatchesByEdition(db, editionIds) : countByEdition(db, kind, editionIds)),
    matchActivity: (editionIds) => matchActivityByEdition(db, editionIds),
    listEditionRounds: async (editionIds) => {
      const [divisions, phases] = await Promise.all([
        listDivisionsOfEditions(db, editionIds), listPhasesOfEditions(db, editionIds),
      ]);
      const byDivision = new Map(divisions.map((row) => [row.id, row.edition_id]));
      const byPhase = new Map(phases.map((row) => [row.id, row.edition_id]));
      const rounds = await listRoundsUnder(db, [...byDivision.keys()], [...byPhase.keys()]);
      return rounds.map((round) => ({
        edition_id: (byDivision.get(round.division_id!) ?? byPhase.get(round.phase_id!))!,
        name: round.name,
        settings: round.settings,
      }));
    },
    listActiveStaff: async (editionIds) => {
      const staff = await listActiveStaffOfEditions(db, editionIds);
      const people = new Map((await listUserProfiles(db, [...new Set(staff.map((row) => row.user_id))]))
        .map((person) => [person.id, person]));
      return staff.flatMap((row) => {
        const person = people.get(row.user_id);
        return person ? [{ ...row, username: person.name, avatarUrl: person.avatarUrl }] : [];
      });
    },
    listStaffInvolvement: (userId) => listStaffInvolvement(db, userId),
    listPlayerInvolvement: (userId) => listPlayerInvolvement(db, userId),
  };
}

export function tournamentDirectory(db: Database) {
  return createTournamentDirectoryReader(db, directorySources(db));
}

export function myTeamsReader(db: Database): MyTeamsReader {
  return {
    teamsOfUser: async (userId) => {
      const teams = await listUserTeams(db, userId);
      const editions = new Map((await listEditionsById(db, teams.flatMap((team) => team.edition_id ?? [])))
        .map((edition) => [edition.id, edition]));
      const tournaments = new Map(
        (await listTournamentsById(db, [...new Set([...editions.values()].map((row) => row.tournament_id))]))
          .map((tournament) => [tournament.id, tournament]),
      );
      return teams.flatMap((team) => {
        const edition = editions.get(team.edition_id!);
        const tournament = edition && tournaments.get(edition.tournament_id);
        return edition && tournament ? [{ team, edition, tournament }] : [];
      }).sort((a, b) => +b.edition.createdAt - +a.edition.createdAt);
    },
  };
}

export function divisionRepository(dbRead: Database, dbWrite: Database) {
  return createDivisionRepository(dbRead, dbWrite, async (editionId) =>
    (await readEditionWithTournament(dbWrite, editionId, readTournament))?.edition.status);
}

export function assignmentRepository(dbRead: Database, dbWrite: Database) {
  const sources: AssignmentSources = {
    edition: async (editionId) => (await readEditionWithTournament(dbRead, editionId, readTournament))?.edition,
    players: (editionId, unassignedOnly) => listEditionPlayerRows(dbRead, editionId, unassignedOnly),
    playersOfTeams: (editionId, teamIds) => listPlayersOfTeams(dbRead, editionId, teamIds),
    teams: (editionId, unassignedOnly) => listEditionTeamRows(dbRead, editionId, unassignedOnly),
    screenings: (editionId) => listEditionScreeningStates(dbRead, editionId),
    isDivisionTeam: (editionId, divisionId, teamId) => isDivisionTeam(dbRead, editionId, divisionId, teamId),
    countAssigned: (divisionId, type) => countInDivision(dbRead, divisionId, type),
    countPendingAppeals: (editionId) => countPendingAppeals(dbWrite, editionId),
    bracketData: (divisionId) => listDivisionBracketData(dbRead, divisionId) as ReturnType<AssignmentSources['bracketData']>,
    assignPlayer: async (playerId, values) => { await updatePlayer(dbWrite, playerId, values); },
    assignTeam: async (teamId, values) => {
      await dbWrite.transaction(async (tx) => {
        await updateTeam(tx, teamId, values);
        await updatePlayersOfTeam(tx, teamId, values);
      });
    },
    setEditionStatus: async (editionId, status, extra) => {
      await transitionEditionStatus(dbWrite, editionId, status, extra);
    },
  };
  return createDivisionAssignmentRepository(dbRead, dbWrite, sources);
}
