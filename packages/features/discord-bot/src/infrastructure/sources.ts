import type {
  bracketNodes, brackets, editions, entitlements, lobbies, mappools, matches, players, rounds, scheduleRequests, teams,
  tournaments, users,
} from '@osutourney/database';

type Row<T extends { $inferSelect: unknown }> = T['$inferSelect'];
type One<T extends { $inferSelect: unknown }> = Promise<Row<T> | undefined>;
type Many<T extends { $inferSelect: unknown }> = Promise<Array<Row<T>>>;

/** What the slash commands read from other modules; each owner answers for its tables. */
export type DiscordBotSources = {
  guildTournaments(guildId: string): Many<typeof tournaments>;
  tournament(id: number): One<typeof tournaments>;
  /** Of every tournament of the server, newest first: the first one is the current edition. */
  guildEditions(guildId: string): Many<typeof editions>;
  edition(id: number): One<typeof editions>;
  userByDiscordId(discordId: string): One<typeof users>;
  users(ids: number[]): Many<typeof users>;
  entitlement(guildId: string): One<typeof entitlements>;
  lobby(id: number): One<typeof lobbies>;
  /** Latest first. */
  editionLobbies(editionId: number): Many<typeof lobbies>;
  match(id: number): One<typeof matches>;
  matches(ids: number[]): Many<typeof matches>;
  /** In the order they are played. */
  editionMatches(editionId: number): Many<typeof matches>;
  mappool(id: number): One<typeof mappools>;
  editionPools(editionId: number): Many<typeof mappools>;
  /** With the name of the division or phase they hang from. */
  editionRounds(editionId: number): Promise<Array<{ round: Row<typeof rounds>; scope: string | null }>>;
  editionBrackets(editionId: number): Promise<Array<{ bracket: Row<typeof brackets>; scope: string | null }>>;
  bracketNode(id: number): One<typeof bracketNodes>;
  team(id: number): One<typeof teams>;
  teams(ids: number[]): Many<typeof teams>;
  /** By seed. */
  editionTeams(editionId: number): Many<typeof teams>;
  player(id: number): One<typeof players>;
  editionPlayer(editionId: number, userId: number): One<typeof players>;
  editionPlayers(editionId: number): Many<typeof players>;
  activeStaff(editionId: number): Promise<Array<{ user_id: number; roles: unknown }>>;
  scheduleRequest(id: number): One<typeof scheduleRequests>;
};

/** What the roles of a server follow. */
export type RoleSyncSources = {
  /** With the server of its tournament. */
  edition(editionId: number): Promise<{ guildId: string | null; settings: unknown } | undefined>;
  discordId(userId: number): Promise<string | null>;
  team(teamId: number): Promise<{ edition_id: number | null; name: string; settings: unknown } | undefined>;
  teamMemberUserIds(teamId: number): Promise<number[]>;
  saveTeamSettings(teamId: number, settings: Record<string, unknown>): Promise<unknown>;
};
