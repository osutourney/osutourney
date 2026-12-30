import { communityImageColumns } from '@osutourney/community';
import type { DbPair } from '@osutourney/database';
import { editionImageColumns, readEditionWithTournament, updateEditionRow } from '@osutourney/edition';
import { mappoolImageColumns, readMappool, updateMappool } from '@osutourney/mappool';
import type { ImageColumns, MediaSources } from '@osutourney/media';
import { productImageColumns, readWorkspace, updateWorkspace } from '@osutourney/product';
import { isTeamPlayer, patchTeamSettings, readTeam, rosterImageColumns, updateTeam } from '@osutourney/roster';
import { patchTournamentSettings, readTournament, tournamentImageColumns, updateTournamentRow } from '@osutourney/tournament';

export const IMAGE_COLUMNS: ImageColumns = [
  ...tournamentImageColumns, ...editionImageColumns, ...mappoolImageColumns,
  ...rosterImageColumns, ...productImageColumns, ...communityImageColumns,
];

/** Media's rows, read and written by the modules that own them. */
export function mediaSources({ dbRead, dbWrite }: DbPair): MediaSources {
  const first = async <T>(query: PromiseLike<T[]>) => (await query)[0];
  const team = (id: number, values: Record<string, unknown>) => first(updateTeam(dbWrite, id, values).returning());
  const tournament = (id: number, values: Record<string, unknown>) =>
    first(updateTournamentRow(dbWrite, id, values).returning());
  return {
    imageColumns: IMAGE_COLUMNS,
    edition: async (id) => (await readEditionWithTournament(dbRead, id, readTournament))?.edition,
    tournament: (id) => readTournament(dbRead, id),
    mappool: (id) => readMappool(dbRead, id),
    team: (id) => readTeam(dbRead, id),
    workspace: (id) => readWorkspace(dbRead, id),
    isTeamPlayer: (teamId, userId) => isTeamPlayer(dbRead, teamId, userId),
    updateEdition: (id, values) => first(updateEditionRow(dbWrite, id, values).returning()),
    updateTournament: tournament,
    updateMappool: (id, values) => first(updateMappool(dbWrite, id, values).returning()),
    updateTeam: team,
    updateWorkspace: (id, values) => first(updateWorkspace(dbWrite, id, values).returning()),
    patchTournamentSettings: (id, set, remove, logoUrl) => first(patchTournamentSettings(
      dbWrite, id, set, remove, logoUrl === undefined ? {} : { logoUrl },
    ).returning()),
    patchTeamSettings: (id, set, remove) => first(patchTeamSettings(dbWrite, id, set, remove).returning()),
  };
}
