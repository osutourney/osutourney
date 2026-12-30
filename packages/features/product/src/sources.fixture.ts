/** Test double of the owners' reads: each one selects its table from the same stubbed connection. */
import {
  beatmaps, bracketNodes, editions, lobbies, mappools, players, rounds, teamInvites, teams, tournaments, users,
} from '@osutourney/database';
import type { ProductSources, Reads } from './infrastructure/sources.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function stubSources(): ProductSources {
  const many = async (db: Reads, table: unknown): Promise<any[]> => (
    await (db as any).select().from(table).where()
  );
  const one = async (db: Reads, table: unknown): Promise<any> => (await many(db, table))[0];
  const locked = async (db: Reads, table: unknown): Promise<any> => (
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
  };
}
