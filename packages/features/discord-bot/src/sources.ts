import type { FollowTarget } from '@osutourney/contracts/community';
import type { bracketNodes, brackets, lobbies, matches, rounds } from '@osutourney/database/competition';
import type { editions } from '@osutourney/database/edition';
import type { users } from '@osutourney/database/identity';
import type { mappools } from '@osutourney/database/mappool';
import type { scheduleRequests } from '@osutourney/database/product';
import type { players, teams } from '@osutourney/database/roster';
import type { tournaments } from '@osutourney/database/tournament';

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
  /** Stores the role of a team that has none; returns the one it ends up with. */
  claimTeamRole(teamId: number, roleId: string): Promise<string | null>;
};

/** What the slash commands change in other modules, through their owners. */
export type DiscordBotWrites = {
  unlinkDiscord(userId: number): Promise<unknown>;
  appendAuditLog(entry: {
    action: string; entityType: string; entityId: string | null; actor_id: number | null; after: unknown;
    metadata: Record<string, unknown>;
  }): Promise<unknown>;
  createJobRun(values: { jobName: string; status: string; input: Record<string, unknown> }): Promise<{ id: number } | undefined>;
  createTournament(values: {
    main_guild_id: string; ownerUserId: number; name: string; shortName: string; active: boolean;
  }): One<typeof tournaments>;
  updateTournament(id: number, values: { name?: string; shortName?: string }): One<typeof tournaments>;
  /** Stores the role of a team that has none; returns the one it ends up with. */
  claimTeamRole(teamId: number, roleId: string): Promise<string | null>;
  publishMappool(id: number): One<typeof mappools>;
  createLobby(values: {
    edition_id: number; name: string; round_id: number | null; status: string;
  }): One<typeof lobbies>;
  /** Moves the lobby and its match; `reopen` puts it back as scheduled. */
  scheduleLobby(id: number, at: Date, reopen: boolean): One<typeof lobbies>;
  /** Writes only these keys: the autoreferee and the dashboard save theirs in the same settings. */
  mergeLobbySettings(id: number, values: Record<string, unknown>, columns?: { externalId?: string }): One<typeof lobbies>;
  /** For lists: `change` sees the settings with the row locked until they are saved. */
  changeLobbySettings(id: number, change: (settings: unknown) => Record<string, unknown>): One<typeof lobbies>;
};

export type DiscordBotData = DiscordBotSources & DiscordBotWrites;

/** What a member follows; the community module keeps the list. */
export type BotFollows = {
  list(userId: number): Promise<FollowTarget[]>;
  follow(userId: number, target: FollowTarget): Promise<unknown>;
  unfollow(userId: number, target: FollowTarget): Promise<unknown>;
};

export type BotShiftAnswer = { result: 'confirmed' | 'released' | 'taken' | 'gone' };

/** The places of staff on matches, answered from buttons; the community module keeps them. */
export type BotShifts = {
  info(shiftId: number): Promise<{ editionId: number; role: string } | undefined>;
  answer(shiftId: number, userId: number, yes: boolean): Promise<BotShiftAnswer>;
  take(shiftId: number, userId: number): Promise<BotShiftAnswer>;
};
