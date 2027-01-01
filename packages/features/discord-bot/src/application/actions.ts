/** Edition capability a command needs; the same names the dashboard checks. */
export type BotCapability =
  | 'manageAll' | 'modifyLobbies' | 'modifyScores' | 'modifyBracketNodes' | 'modifyMappools' | 'joinLobbyAsReferee'
  | 'joinLobbyAsStreamer' | 'joinLobbyAsCaster';

export type BotLobbyChoice = { edition_id: number; lobby_id: number; team_id: number; from_lobby_id?: number | null };

export type BotScheduleRequest = {
  edition_id: number;
  team_id: number | null;
  requested_by: number;
  kind: 'qualifier_propose_lobby' | 'bracket_propose_time';
  payload: Record<string, unknown>;
};

/**
 * What the slash commands do through the same use cases as the web, so a command never skips
 * the registration window, the roster rules or the bracket. The API provides it.
 */
export type DiscordBotActions = {
  hasCapability(editionId: number, userId: number, capability: BotCapability): Promise<boolean>;
  registerPlayer(editionId: number, userId: number): Promise<unknown>;
  createTeam(
    editionId: number, captainId: number, input: { name: string; memberNames: string[] },
  ): Promise<{ id: number; name: string; settings?: unknown }>;
  invitePlayer(editionId: number, captainId: number, member: string): Promise<unknown>;
  /** `status` is `accepted` when the captain had already invited the player. */
  requestToJoin(editionId: number, userId: number, teamId: number): Promise<{ status: string } | undefined>;
  setStaff(editionId: number, userId: number, input: { roles?: string[]; active: boolean }, actorId: number): Promise<unknown>;
  /** With its default division and the actor as host, as on the website. */
  createEdition(tournamentId: number, name: string, actorId?: number): Promise<{ id: number; name: string } | undefined>;
  setEditionStatus(editionId: number, status: string): Promise<unknown>;
  advanceNode(nodeId: number, winnerTeamId: number, actorId: number): Promise<unknown>;
  forfeitLobby(lobbyId: number, winnerTeamId: number, actorId: number): Promise<unknown>;
  /** The team the user acts for in the edition; the one named only if they belong to it. */
  editionTeamId(editionId: number, userId: number, teamId?: number | null): Promise<number>;
  joinQualifierLobby(input: BotLobbyChoice): Promise<{ id: number; name: string | null }>;
  switchQualifierLobby(input: BotLobbyChoice): Promise<{ id: number; name: string | null }>;
  requestSchedule(input: BotScheduleRequest): Promise<{ id: number }>;
  approveSchedule(requestId: number): Promise<unknown>;
};
