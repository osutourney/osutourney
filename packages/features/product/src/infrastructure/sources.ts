import type {
  beatmaps, Database, editions, lobbies, mappools, players, rounds, teamInvites, teams, tournaments, users,
} from '@osutourney/database';

type Row<T extends { $inferSelect: unknown }> = T['$inferSelect'];
/** A connection or a transaction. */
export type Reads = Pick<Database, 'select'>;
type One<T extends { $inferSelect: unknown }> = Promise<Row<T> | undefined>;
type Many<T extends { $inferSelect: unknown }> = Promise<Array<Row<T>>>;

/**
 * What sheets, workspaces and schedule requests read from other modules; each owner answers for
 * its tables. Every read takes the handle, so it also works inside product's transactions.
 */
export type ProductSources = {
  edition(db: Reads, id: number): One<typeof editions>;
  tournament(db: Reads, id: number): One<typeof tournaments>;
  round(db: Reads, id: number): One<typeof rounds>;
  editionRounds(db: Reads, editionId: number): Many<typeof rounds>;
  /** Bracket matches in the order they are played. */
  editionNodes(db: Reads, editionId: number, nodeId?: number): Promise<Array<{ id: number; state: unknown }>>;
  lobby(db: Reads, id: number, lock?: boolean): One<typeof lobbies>;
  editionLobbies(db: Reads, editionId: number): Many<typeof lobbies>;
  nodeLobbies(db: Reads, editionId: number, nodeId: number): Many<typeof lobbies>;
  mappool(db: Reads, id: number): One<typeof mappools>;
  editionPools(db: Reads, editionId: number): Many<typeof mappools>;
  roundPools(db: Reads, roundIds: number[]): Many<typeof mappools>;
  /** In pool order. */
  poolBeatmaps(db: Reads, mappoolId: number): Many<typeof beatmaps>;
  beatmaps(db: Reads, ids: number[]): Many<typeof beatmaps>;
  beatmapsByOsuIds(db: Reads, osuIds: number[]): Many<typeof beatmaps>;
  team(db: Reads, id: number): One<typeof teams>;
  /** Held until the transaction ends. */
  lockTeam(db: Reads, id: number): One<typeof teams>;
  teams(db: Reads, ids: number[]): Many<typeof teams>;
  editionTeams(db: Reads, editionId: number): Many<typeof teams>;
  captainedTeams(db: Reads, editionId: number, userId: number): Many<typeof teams>;
  /** Ordered by id. */
  teamPlayers(db: Reads, teamId: number): Many<typeof players>;
  editionPlayer(db: Reads, editionId: number, userId: number): One<typeof players>;
  lockPlayer(db: Reads, id: number): One<typeof players>;
  invite(db: Reads, teamId: number, userId: number): One<typeof teamInvites>;
  invites(db: Reads, teamId: number): Many<typeof teamInvites>;
  /** Ordered by name. */
  users(db: Reads, ids: number[]): Many<typeof users>;
  userIdByDiscordId(db: Reads, discordId: string): Promise<number | null>;
};
