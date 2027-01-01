import type { DbPair } from '@osutourney/database';
import type { MemberRoleSources } from '@osutourney/discord-bot';
import { listEditionsOfTournamentIds } from '@osutourney/edition';
import { listUsers } from '@osutourney/identity';
import { listActiveStaffOfEditions, listEditionPlayersById, listEditionTeamsBySeed } from '@osutourney/roster';
import { listTournamentsWithGuild } from '@osutourney/tournament';

const OVER = new Set(['completed', 'archived']);

export function memberRoleSources({ dbRead }: DbPair): MemberRoleSources {
  return {
    async runningEditions() {
      const guilds = new Map((await listTournamentsWithGuild(dbRead)).map((row) => [row.id, row.guildId]));
      const editions = await listEditionsOfTournamentIds(dbRead, [...guilds.keys()]);
      return editions.flatMap((edition) => {
        const guildId = guilds.get(edition.tournament_id);
        return guildId && !OVER.has(edition.status) ? [{ id: edition.id, guildId, settings: edition.settings }] : [];
      });
    },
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
