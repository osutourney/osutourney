import { competitionResourceParent } from '@osutourney/competition';
import type { Database } from '@osutourney/database';
import { editionResourceParent, findLatestEditionId, readEditionWithTournament } from '@osutourney/edition';
import { mappoolResourceParent } from '@osutourney/mappool';
import { productResourceParent } from '@osutourney/product';
import type { EditionSources } from '@osutourney/roster';
import { listGuildTournamentIds, readDivision, readTournament } from '@osutourney/tournament';

/** Which edition things belong to, each answered by the module that stores it. */
export function editionSources(db: Database): EditionSources {
  return {
    locate: (kind, id) => {
      switch (kind) {
        case 'mappool':
        case 'beatmap':
          return mappoolResourceParent(db, kind, id);
        case 'teamSheet':
        case 'workspace':
        case 'availability':
        case 'scheduleRequest':
          return productResourceParent(db, kind, id);
        case 'phase':
        case 'eligibilityPolicy':
        case 'compositionTemplate':
          return editionResourceParent(db, kind, id);
        case 'division':
          return readDivision(db, id).then((row) => row && { editionId: row.edition_id });
        default:
          return competitionResourceParent(db, kind, id);
      }
    },
    editionOfDivision: async (id) => (await readDivision(db, id))?.edition_id ?? null,
    editionOfPhase: async (id) => (await editionResourceParent(db, 'phase', id))?.editionId ?? null,
    editionExists: async (id) => (await readEditionWithTournament(db, id, readTournament)) !== undefined,
    latestEdition: async (scope, among) => findLatestEditionId(
      db,
      'tournamentId' in scope ? [scope.tournamentId] : await listGuildTournamentIds(db, scope.guildId),
      among,
    ),
    hostOfEdition: async (id) => {
      const row = await readEditionWithTournament(db, id, readTournament);
      return row
        ? { tournamentId: row.edition.tournament_id, guildId: row.guildId, ownerUserId: row.ownerUserId }
        : null;
    },
    hostOfTournament: async (id) => {
      const row = await readTournament(db, id);
      return row ? { guildId: row.main_guild_id, ownerUserId: row.ownerUserId } : null;
    },
  };
}
