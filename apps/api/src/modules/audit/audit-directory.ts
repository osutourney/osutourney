import type { AuditDirectory } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import { listEditionNames } from '@osutourney/edition';
import { findUserIdsByName, listUserProfiles } from '@osutourney/identity';
import { listGuildTournaments } from '@osutourney/tournament';

export function auditDirectory(db: Database): AuditDirectory {
  return {
    people: (ids) => listUserProfiles(db, ids),
    userIdsNamed: (needle) => findUserIdsByName(db, needle),
    editionsOfGuild: async (guildId) => {
      const tournaments = new Map((await listGuildTournaments(db, guildId)).map((row) => [row.id, row.name]));
      return (await listEditionNames(db, [...tournaments.keys()])).map((edition) => ({
        editionId: edition.id,
        editionName: edition.name,
        tournamentId: edition.tournament_id,
        tournamentName: tournaments.get(edition.tournament_id)!,
      }));
    },
  };
}
