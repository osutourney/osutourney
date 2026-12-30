/** Test double of the owners' reads: each one selects its table from the same stubbed connection. */
import { bracketNodes, lobbies, matches, rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { players, teamInvites, teams } from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import type { Handle, ProductSources } from '../sources.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function stubSources(): ProductSources {
  const many = async (db: Handle, table: unknown): Promise<any[]> => (
    await (db as any).select().from(table).where()
  );
  const one = async (db: Handle, table: unknown): Promise<any> => (await many(db, table))[0];
  const locked = async (db: Handle, table: unknown): Promise<any> => (
    (await (db as any).select().from(table).where().for('update').limit(1))[0]
  );
  return {
    edition: (db) => one(db, editions),
    tournament: (db) => one(db, tournaments),
    round: (db) => one(db, rounds),
    editionRounds: (db) => many(db, rounds),
    editionNodes: (db) => many(db, bracketNodes),
    lobby: (db, _id, lock) => (lock ? locked(db, lobbies) : one(db, lobbies)),
    editionLobbies: (db) => many(db, lobbies),
    nodeLobbies: (db) => many(db, lobbies),
    mappool: (db) => one(db, mappools),
    editionPools: (db) => many(db, mappools),
    roundPools: (db) => many(db, mappools),
    poolBeatmaps: (db) => many(db, beatmaps),
    beatmaps: (db) => many(db, beatmaps),
    beatmapsByOsuIds: (db) => many(db, beatmaps),
    team: (db) => one(db, teams),
    lockTeam: (db) => locked(db, teams),
    teams: (db) => many(db, teams),
    editionTeams: (db) => many(db, teams),
    captainedTeams: (db) => many(db, teams),
    teamPlayers: (db) => many(db, players),
    editionPlayer: (db) => one(db, players),
    lockPlayer: (db) => locked(db, players),
    invite: (db) => one(db, teamInvites),
    invites: (db) => many(db, teamInvites),
    users: (db) => many(db, users),
    userIdByDiscordId: async (db) => (await one(db, users))?.id ?? null,
    insertTeam: async (db, values) => (await (db as any).insert(teams).values(values).returning())[0],
    updateTeam: async (db, _id, values) => (await (db as any).update(teams).set(values).where().returning())[0],
    updatePlayer: async (db, _id, values) => { await (db as any).update(players).set(values).where(); },
    upsertTeamInvite: async (db, team_id, user_id, values) => (
      await (db as any).insert(teamInvites).values({ team_id, user_id, ...values }).returning()
    )[0],
    answerTeamInvite: async (db, _id, status) => (
      await (db as any).update(teamInvites).set({ status }).where().returning()
    )[0],
    insertLobby: async (db, values) => (await (db as any).insert(lobbies).values(values).returning())[0],
    updateLobby: async (db, _id, values) => { await (db as any).update(lobbies).set(values).where(); },
    rescheduleLobbies: async (db, _ids, scheduledAt, updatedAt) => {
      await (db as any).update(lobbies).set({ scheduledAt, updatedAt }).where();
    },
    rescheduleMatchesOfLobbies: async (db, _editionId, _lobbyIds, scheduledAt, updatedAt) => {
      await (db as any).update(matches).set({ scheduledAt, updatedAt }).where();
    },
  };
}
