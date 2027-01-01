import { createAuditWriter } from '@osutourney/audit';
import type { ShiftSources } from '@osutourney/community';
import {
  createCompetitionRepository, joinLobbyStaff, leaveLobbyStaff, listStaffableLobbies,
} from '@osutourney/competition';
import { lobbyRoleSchema } from '@osutourney/contracts/competition';
import type { Database } from '@osutourney/database';
import { listUsers } from '@osutourney/identity';
import { listActiveStaffOfEditions } from '@osutourney/roster';
import { listTournamentsById } from '@osutourney/tournament';
import { competitionSources } from './competition-sources.js';
import { listGuildEditions } from './guild-editions.js';

export function shiftSources(db: Database): ShiftSources {
  return {
    lobbies: (editionIds, since) => listStaffableLobbies(db, editionIds, since),
    async editions() {
      const editions = await listGuildEditions(db);
      const tournaments = new Map(
        (await listTournamentsById(db, editions.map((edition) => edition.tournament_id))).map((row) => [row.id, row]),
      );
      return editions.map((edition) => ({
        id: edition.id,
        name: `${tournaments.get(edition.tournament_id)?.name ?? ''} · ${edition.name}`,
        status: edition.status,
        settings: edition.settings,
        tournamentSettings: tournaments.get(edition.tournament_id)?.settings,
      }));
    },
    async staff(editionIds) {
      const rows = await listActiveStaffOfEditions(db, editionIds);
      return rows.map((row) => ({ editionId: row.edition_id, userId: row.user_id, roles: row.roles }));
    },
    people: (userIds) => listUsers(db, userIds),
    async setLobbyStaff(lobbyId, role, userId, mode) {
      const change = mode === 'join' ? joinLobbyStaff : leaveLobbyStaff;
      await change(
        createCompetitionRepository(db, db, competitionSources), createAuditWriter(db),
        lobbyId, lobbyRoleSchema.parse(role), userId, String(userId),
      );
    },
  };
}
