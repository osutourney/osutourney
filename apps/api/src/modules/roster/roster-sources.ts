import { teamHasHistory } from '@osutourney/competition';
import type { DbPair } from '@osutourney/database';
import { readEditionWithTournament } from '@osutourney/edition';
import { findUser, listUsers, patchUserProfile } from '@osutourney/identity';
import type { RosterSources } from '@osutourney/roster';
import { listDivisionsById, readTournament } from '@osutourney/tournament';

/** Roster's questions about other modules, answered by the ones that own the data. */
export function rosterSources({ dbRead, dbWrite }: DbPair): RosterSources {
  const on = (fresh?: boolean) => (fresh ? dbWrite : dbRead);
  return {
    edition: async (id, fresh) => (await readEditionWithTournament(on(fresh), id, readTournament))?.edition,
    tournament: (id) => readTournament(dbRead, id),
    users: (ids, fresh) => listUsers(on(fresh), ids),
    findUser: (by, value) => findUser(dbRead, by, value),
    divisions: (ids) => listDivisionsById(dbRead, ids),
    saveOsuProfile: (userId, osuIdentity, columns) => patchUserProfile(dbWrite, userId, { osuIdentity }, columns),
    teamHasHistory: (teamId) => teamHasHistory(dbRead, teamId),
  };
}
