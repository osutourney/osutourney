import { listRoundsUnder } from '@osutourney/competition';
import type { Database } from '@osutourney/database';
import { createEditionRepository, type EditionRepositorySources } from '@osutourney/edition';
import { listUserProfiles } from '@osutourney/identity';
import { movePlacement, readTeamPlacement } from '@osutourney/ladder';
import { clearStarRatingsOfEdition } from '@osutourney/mappool';
import { countPendingAppeals, listEditionEntrants, listActiveStaffOfEditions, readPlayer, updatePlayer } from '@osutourney/roster';
import { listEditionDivisions, readTournament } from '@osutourney/tournament';

/** The edition repository with its questions about other modules answered by their owners. */
export function editionRepository(dbRead: Database, dbWrite: Database) {
  const sources: EditionRepositorySources = {
    tournament: (id) => readTournament(dbRead, id),
    activeStaff: async (editionIds) => {
      const staff = await listActiveStaffOfEditions(dbRead, editionIds);
      const people = new Map((await listUserProfiles(dbRead, [...new Set(staff.map((row) => row.user_id))]))
        .map((person) => [person.id, person]));
      return staff.flatMap((row) => {
        const person = people.get(row.user_id);
        return person ? [{ ...row, username: person.name, avatarUrl: person.avatarUrl }] : [];
      });
    },
    player: (id) => readPlayer(dbRead, id),
    updatePlayer: async (id, values) => (await updatePlayer(dbWrite, id, values).returning())[0],
    teamPlacement: (editionId, teamId) => readTeamPlacement(dbRead, editionId, teamId),
    movePlacement: (placementId, divisionId, metadata) => movePlacement(dbWrite, placementId, divisionId, metadata),
    divisions: (editionId) => Promise.resolve(listEditionDivisions(dbRead, editionId)),
    roundsUnder: (divisionIds, phaseIds) => Promise.resolve(listRoundsUnder(dbRead, divisionIds, phaseIds)),
    countPendingAppeals: (editionId) => countPendingAppeals(dbWrite, editionId),
    countEntrants: async (editionId) => (await listEditionEntrants(dbWrite, editionId)).length,
    clearStarRatings: async (tx, editionId) => { await clearStarRatingsOfEdition(tx as Database, editionId); },
  };
  return createEditionRepository(dbRead, dbWrite, sources);
}
