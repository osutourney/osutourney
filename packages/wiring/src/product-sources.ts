import {
  createCompetitionStore, insertLobby, listEditionLobbies, listEditionNodes, listNodeLobbies, readLobby, readRound,
  rescheduleLobbies, rescheduleMatchesOfLobbies, updateLobbyRow,
} from '@osutourney/competition';
import type { Database } from '@osutourney/database';
import { readEdition } from '@osutourney/edition';
import { findUserIdByDiscordId, listUsersByName } from '@osutourney/identity';
import {
  listBeatmapsByIds, listBeatmapsByOsuIds, listEditionPools, listPoolBeatmaps, listPoolsOfRounds, readMappool,
} from '@osutourney/mappool';
import type { ProductSources } from '@osutourney/product';
import {
  answerTeamInvite, insertTeam, listCaptainedTeams, listEditionTeamRows, listPlayersOfTeamById, listTeamInvites,
  listTeamsByIds, lockPlayer, lockTeam, readEditionPlayer, readTeam, readTeamInvite, updatePlayer, updateTeam,
  upsertTeamInvite,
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

  insertTeam: on(async (db, values: Parameters<typeof insertTeam>[1]) => (
    (await insertTeam(db, values).returning())[0]
  )),
  updateTeam: on(async (db, id: number, values: Parameters<typeof updateTeam>[2]) => (
    (await updateTeam(db, id, values).returning())[0]
  )),
  updatePlayer: on(async (db, id: number, values: Parameters<typeof updatePlayer>[2]) => {
    await updatePlayer(db, id, values);
  }),
  upsertTeamInvite: on(async (
    db, teamId: number, userId: number, values: Parameters<typeof upsertTeamInvite>[3],
  ) => (await upsertTeamInvite(db, teamId, userId, values).returning())[0]),
  answerTeamInvite: on(async (db, id: number, status: 'accepted' | 'declined') => (
    (await answerTeamInvite(db, id, status).returning())[0]
  )),
  insertLobby: on(async (db, values: Parameters<typeof insertLobby>[1]) => (
    (await insertLobby(db, values).returning())[0]
  )),
  updateLobby: on(async (db, id: number, values: Parameters<typeof updateLobbyRow>[2]) => {
    await updateLobbyRow(db, id, values);
  }),
  rescheduleLobbies: on(async (db, ids: number[], scheduledAt: Date, updatedAt: Date) => {
    await rescheduleLobbies(db, ids, scheduledAt, updatedAt);
  }),
  rescheduleMatchesOfLobbies: on(async (
    db, editionId: number, lobbyIds: number[], scheduledAt: Date, updatedAt: Date,
  ) => {
    await rescheduleMatchesOfLobbies(db, editionId, lobbyIds, scheduledAt, updatedAt);
  }),
};
