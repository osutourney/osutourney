import { appendAuditLog } from '@osutourney/audit';
import type { ShiftSources } from '@osutourney/community';
import { changeLobbySettingsRow, listStaffableLobbies, lobbyStaffPatch, type LobbyRole } from '@osutourney/competition';
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';
import type { Database } from '@osutourney/database';
import { listEditionsOfTournamentIds } from '@osutourney/edition';
import { listUsers } from '@osutourney/identity';
import { listActiveStaffOfEditions } from '@osutourney/roster';
import { discordAnnouncementsChannel } from '@osutourney/rules/discord-setup';
import { listTournamentsById, listTournamentsWithGuild } from '@osutourney/tournament';

const OVER = new Set(['completed', 'archived']);
const HOSTS = new Set(['host', 'co_host']);

export function shiftSources(db: Database): ShiftSources {
  const running = async () => {
    const guilds = await listTournamentsWithGuild(db);
    const editions = await listEditionsOfTournamentIds(db, guilds.map((row) => row.id));
    return editions.filter((edition) => !OVER.has(edition.status));
  };
  return {
    lobbies: async (since) => listStaffableLobbies(db, (await running()).map((edition) => edition.id), since),
    async editions(editionIds) {
      const wanted = new Set(editionIds);
      const editions = (await running()).filter((edition) => wanted.has(edition.id));
      const [tournaments, staff] = await Promise.all([
        listTournamentsById(db, editions.map((edition) => edition.tournament_id)),
        listActiveStaffOfEditions(db, editionIds),
      ]);
      return editions.map((edition) => ({
        id: edition.id,
        name: `${tournaments.find((row) => row.id === edition.tournament_id)?.name ?? ''} · ${edition.name}`,
        tournamentSettings: tournaments.find((row) => row.id === edition.tournament_id)?.settings,
        channelId: discordAnnouncementsChannel(edition.settings),
        hostUserIds: staff.filter((row) => row.edition_id === edition.id
          && Array.isArray(row.roles) && row.roles.some((role) => HOSTS.has(String(role)))).map((row) => row.user_id),
      }));
    },
    people: (userIds) => listUsers(db, userIds),
    async setLobbyStaff(lobbyId, role, userId, mode) {
      await changeLobbySettingsRow(db, lobbyId, (settings) =>
        lobbyStaffPatch(readLobbySettings(settings), role as LobbyRole, userId, mode));
    },
    async audit(action, lobbyId, userId, role) {
      await appendAuditLog(db, {
        action, entityType: 'lobby', entityId: String(lobbyId), actor_id: userId, after: { role }, metadata: {},
      });
    },
  };
}
