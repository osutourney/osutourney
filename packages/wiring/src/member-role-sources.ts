import type { DbPair } from '@osutourney/database';
import type { MemberRoleSources } from '@osutourney/discord-bot';
import { listUsers } from '@osutourney/identity';
import { listActiveStaffOfEditions, listEditionPlayersById, listEditionTeamsBySeed } from '@osutourney/roster';
import { listGuildEditions } from './guild-editions.js';

export function memberRoleSources({ dbRead }: DbPair): MemberRoleSources {
  return {
    guildEditions: () => listGuildEditions(dbRead),
    async members(editionId) {
      const [players, teams, staff] = await Promise.all([
        listEditionPlayersById(dbRead, editionId),
        listEditionTeamsBySeed(dbRead, editionId),
        listActiveStaffOfEditions(dbRead, [editionId]),
      ]);
      return { players, teams, staff };
    },
    async discordIds(userIds) {
      const rows = await listUsers(dbRead, userIds);
      return new Map(rows.flatMap((row) => (row.discordId ? [[row.id, row.discordId]] : [])));
    },
  };
}
