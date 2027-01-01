import type { DbPair } from '@osutourney/database';
import type { RoleSyncSources } from '@osutourney/discord-bot';
import { readEditionWithTournament } from '@osutourney/edition';
import { readUser } from '@osutourney/identity';
import { listTeamMemberUserIds, readTeam, claimTeamDiscordRole } from '@osutourney/roster';
import { readTournament } from '@osutourney/tournament';

export function roleSyncSources({ dbRead, dbWrite }: DbPair): RoleSyncSources {
  return {
    async edition(editionId) {
      const row = await readEditionWithTournament(dbRead, editionId, readTournament);
      return row ? { guildId: row.guildId, settings: row.edition.settings } : undefined;
    },
    discordId: async (userId) => (await readUser(dbRead, userId))?.discordId ?? null,
    team: (teamId) => readTeam(dbRead, teamId),
    teamMemberUserIds: (teamId) => listTeamMemberUserIds(dbRead, teamId),
    claimTeamRole: (teamId, roleId) => claimTeamDiscordRole(dbWrite, teamId, roleId),
  };
}
