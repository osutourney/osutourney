import type { lobbies, rounds } from '@osutourney/database/competition';
import type { editions } from '@osutourney/database/edition';
import type { users } from '@osutourney/database/identity';
import type { beatmaps, mappools } from '@osutourney/database/mappool';
import type { players, teamInvites, teams } from '@osutourney/database/roster';
import type { tournaments } from '@osutourney/database/tournament';

/**
 * A connection or a transaction of product's store, handed on as it is to the module that owns a
 * table, so that module's read or write takes part in product's transaction.
 */
export type Handle = unknown;

type Row<T extends { $inferSelect: unknown }> = T['$inferSelect'];
type One<T extends { $inferSelect: unknown }> = Promise<Row<T> | undefined>;
type Many<T extends { $inferSelect: unknown }> = Promise<Array<Row<T>>>;

/**
 * What sheets, workspaces and schedule requests ask of other modules; each owner answers for its
 * tables. Every call takes the handle, so it also works inside product's transactions.
 */
export type ProductSources = {
  edition(db: Handle, id: number): One<typeof editions>;
  tournament(db: Handle, id: number): One<typeof tournaments>;
  round(db: Handle, id: number): One<typeof rounds>;
  editionRounds(db: Handle, editionId: number): Many<typeof rounds>;
  /** Bracket matches in the order they are played. */
  editionNodes(db: Handle, editionId: number, nodeId?: number): Promise<Array<{ id: number; state: unknown }>>;
  lobby(db: Handle, id: number, lock?: boolean): One<typeof lobbies>;
  editionLobbies(db: Handle, editionId: number): Many<typeof lobbies>;
  nodeLobbies(db: Handle, editionId: number, nodeId: number): Many<typeof lobbies>;
  mappool(db: Handle, id: number): One<typeof mappools>;
  editionPools(db: Handle, editionId: number): Many<typeof mappools>;
  roundPools(db: Handle, roundIds: number[]): Many<typeof mappools>;
  /** In pool order. */
  poolBeatmaps(db: Handle, mappoolId: number): Many<typeof beatmaps>;
  beatmaps(db: Handle, ids: number[]): Many<typeof beatmaps>;
  beatmapsByOsuIds(db: Handle, osuIds: number[]): Many<typeof beatmaps>;
  team(db: Handle, id: number): One<typeof teams>;
  /** Held until the transaction ends. */
  lockTeam(db: Handle, id: number): One<typeof teams>;
  teams(db: Handle, ids: number[]): Many<typeof teams>;
  editionTeams(db: Handle, editionId: number): Many<typeof teams>;
  captainedTeams(db: Handle, editionId: number, userId: number): Many<typeof teams>;
  /** Ordered by id. */
  teamPlayers(db: Handle, teamId: number): Many<typeof players>;
  editionPlayer(db: Handle, editionId: number, userId: number): One<typeof players>;
  lockPlayer(db: Handle, id: number): One<typeof players>;
  invite(db: Handle, teamId: number, userId: number): One<typeof teamInvites>;
  invites(db: Handle, teamId: number): Many<typeof teamInvites>;
  /** Ordered by name. */
  users(db: Handle, ids: number[]): Many<typeof users>;
  userIdByDiscordId(db: Handle, discordId: string): Promise<number | null>;

  insertTeam(db: Handle, values: typeof teams.$inferInsert): One<typeof teams>;
  updateTeam(db: Handle, id: number, values: Partial<typeof teams.$inferInsert>): One<typeof teams>;
  updatePlayer(db: Handle, id: number, values: Partial<typeof players.$inferInsert>): Promise<void>;
  /** One row per user and team: inviting again reopens it. */
  upsertTeamInvite(
    db: Handle, teamId: number, userId: number, values: { invited_by: number; expiresAt: Date | null },
  ): One<typeof teamInvites>;
  answerTeamInvite(db: Handle, id: number, status: 'accepted' | 'declined'): One<typeof teamInvites>;
  insertLobby(db: Handle, values: typeof lobbies.$inferInsert): One<typeof lobbies>;
  updateLobby(db: Handle, id: number, values: Partial<typeof lobbies.$inferInsert>): Promise<void>;
  rescheduleLobbies(db: Handle, ids: number[], scheduledAt: Date, updatedAt: Date): Promise<void>;
  rescheduleMatchesOfLobbies(
    db: Handle, editionId: number, lobbyIds: number[], scheduledAt: Date, updatedAt: Date,
  ): Promise<void>;
};
