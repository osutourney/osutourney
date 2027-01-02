import type { CompetitionSources } from '@osutourney/competition';
import {
  listActiveEditions, listEditionPhases, listEditionsById, readEdition, readEditionGuildId, readPhase,
} from '@osutourney/edition';
import { listUsers } from '@osutourney/identity';
import {
  listBeatmapsByIds, listBeatmapsOfPools, listEditionPools, listPoolsByIds, listPoolsOfRounds,
} from '@osutourney/mappool';
import { listUserAvailabilities } from '@osutourney/product';
import { listEditionPlayersById, listEditionTeamRows, readTeam } from '@osutourney/roster';
import { listDivisionRows, readDivision, readTournament } from '@osutourney/tournament';

export const competitionSources: CompetitionSources = {
  edition: readEdition,
  activeEditions: listActiveEditions,
  editions: listEditionsById,
  guildId: (db, editionId) => readEditionGuildId(db, editionId, readTournament),
  tournament: readTournament,
  phase: readPhase,
  phases: listEditionPhases,
  division: readDivision,
  divisions: listDivisionRows,
  teams: (db, editionId) => listEditionTeamRows(db, editionId, false),
  team: readTeam,
  players: listEditionPlayersById,
  users: listUsers,
  availabilities: listUserAvailabilities,
  editionPools: listEditionPools,
  roundPools: listPoolsOfRounds,
  pools: listPoolsByIds,
  beatmaps: listBeatmapsByIds,
  poolBeatmaps: listBeatmapsOfPools,
};
