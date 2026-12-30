import {
  createCompetitionStore, listEditionLobbies, listEditionNodes, listNodeLobbies, readLobby, readRound,
} from '@osutourney/competition';
import type { Database } from '@osutourney/database';
import { readEdition } from '@osutourney/edition';
import { findUserIdByDiscordId, listUsersByName } from '@osutourney/identity';
import {
  listBeatmapsByIds, listBeatmapsByOsuIds, listEditionPools, listPoolBeatmaps, listPoolsOfRounds, readMappool,
} from '@osutourney/mappool';
import type { ProductSources } from '@osutourney/product';
import {
  listCaptainedTeams, listEditionTeamRows, listPlayersOfTeamById, listTeamInvites, listTeamsByIds, lockPlayer,
  lockTeam, readEditionPlayer, readTeam, readTeamInvite,
} from '@osutourney/roster';
import { readTournament } from '@osutourney/tournament';
import { competitionSources } from './competition-sources.js';

/** Product passes its own connection or transaction to the owner of each table. */
const on = <A extends unknown[], R>(read: (db: Database, ...args: A) => R) =>
  (db: unknown, ...args: A): R => read(db as Database, ...args);

export const productSources: ProductSources = {
  edition: on(readEdition),
  tournament: on(readTournament),
  round: on(readRound),
  editionRounds: on((db, editionId: number) => createCompetitionStore(db, competitionSources)
    .listEditionRounds(editionId) as ReturnType<ProductSources['editionRounds']>),
  editionNodes: on((db, editionId: number, nodeId?: number) => (
    listEditionNodes(db, editionId, competitionSources, nodeId)
  )),
  lobby: on(readLobby),
  editionLobbies: on(listEditionLobbies),
  nodeLobbies: on(listNodeLobbies),
  mappool: on(readMappool),
  editionPools: on(listEditionPools),
  roundPools: on(listPoolsOfRounds),
  poolBeatmaps: on(listPoolBeatmaps),
  beatmaps: on(listBeatmapsByIds),
  beatmapsByOsuIds: on(listBeatmapsByOsuIds),
  team: on(readTeam),
  lockTeam: on(lockTeam),
  teams: on(listTeamsByIds),
  editionTeams: on((db, editionId: number) => listEditionTeamRows(db, editionId, false)),
  captainedTeams: on(listCaptainedTeams),
  teamPlayers: on(listPlayersOfTeamById),
  editionPlayer: on(readEditionPlayer),
  lockPlayer: on(lockPlayer),
  invite: on(readTeamInvite),
  invites: on(listTeamInvites),
  users: on(listUsersByName),
  userIdByDiscordId: on(findUserIdByDiscordId),
};
