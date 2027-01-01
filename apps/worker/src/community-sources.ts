import { readTournament } from '@osutourney/tournament';
import { competitionResourceParent, findExistingFixtures, listEditionMatchIds, listFixtures, listMatchesAwaitingVod } from '@osutourney/competition';
import type { CommunitySources } from '@osutourney/community';
import type { Database } from '@osutourney/database';
import {
  listCompletedEditionIds, listEditionsById, listTournamentEditions, readEditionGuildId, readEditionWithTournament,
} from '@osutourney/edition';
import { listUsers } from '@osutourney/identity';
import { listPublishedPools, readPoolPlace } from '@osutourney/mappool';
import { listEditionParticipants, listTeamNames, listTeamsOfUsers, readTeamEdition } from '@osutourney/roster';
import { listTournamentsById } from '@osutourney/tournament';

/** Community's questions about other modules, answered by the ones that own the data. */
export function communitySources(db: Database): CommunitySources {
  return {
    edition: async (id) => (await readEditionWithTournament(db, id, readTournament))?.edition,
    editions: (ids) => listEditionsById(db, ids),
    editionsOfTournament: (id) => listTournamentEditions(db, id),
    completedEditionIds: () => listCompletedEditionIds(db),
    tournaments: (ids) => listTournamentsById(db, ids),
    people: (ids) => listUsers(db, ids),
    fixtures: (teamIds, matchIds) => listFixtures(db, teamIds, matchIds),
    existingFixtures: (matchIds, lobbyIds) => findExistingFixtures(db, matchIds, lobbyIds),
    matchIdsOfEdition: (id) => listEditionMatchIds(db, id),
    matchEdition: async (id) => (await competitionResourceParent(db, 'match', id) as { editionId?: number } | undefined)?.editionId ?? null,
    guildOfEdition: (id) => readEditionGuildId(db, id, readTournament),
    matchesAwaitingVod: (since) => listMatchesAwaitingVod(db, since),
    teamNames: (ids) => listTeamNames(db, ids),
    teamEdition: (id) => readTeamEdition(db, id),
    teamsOfUsers: (ids) => listTeamsOfUsers(db, ids),
    participants: (id) => listEditionParticipants(db, id),
    pool: (id) => readPoolPlace(db, id),
    publishedPools: (ids) => listPublishedPools(db, ids),
  };
}
