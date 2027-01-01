/** What community asks the modules that own editions, tournaments, people, teams, matches and pools. */
export type SourceEdition = {
  id: number; name: string; status: string; settings: unknown; tournament_id: number;
};
export type SourceTournament = { id: number; name: string; settings: unknown; active: boolean };
export type SourcePerson = { id: number; username: string; avatarUrl: string | null; discordId: string | null };

export type FixtureMatch = {
  id: number; edition_id: number; home_team_id: number | null; away_team_id: number | null;
  winner_team_id: number | null; status: string; scheduledAt: Date | null; endedAt: Date | null;
  lobbyScheduledAt: Date | null; lobbyName: string | null;
  result?: unknown;
};
export type FixtureLobby = {
  id: number; edition_id: number; name: string; status: string; settings: unknown;
  scheduledAt: Date | null; endedAt: Date | null;
};

export type CommunitySources = {
  edition(editionId: number): Promise<SourceEdition | undefined>;
  editions(editionIds: number[]): Promise<SourceEdition[]>;
  /** Newest first. */
  editionsOfTournament(tournamentId: number): Promise<SourceEdition[]>;
  completedEditionIds(): Promise<number[]>;
  tournaments(tournamentIds: number[]): Promise<SourceTournament[]>;
  people(userIds: number[]): Promise<SourcePerson[]>;
  /** Matches of those teams or ids, and the qualifier lobbies of those teams. */
  fixtures(teamIds: number[], matchIds: number[]): Promise<{
    matches: FixtureMatch[]; lobbies: FixtureLobby[]; playedLobbyIds: number[];
  }>;
  existingFixtures(matchIds: number[], lobbyIds: number[]): Promise<{ matchIds: number[]; lobbyIds: number[] }>;
  matchIdsOfEdition(editionId: number): Promise<number[]>;
  matchEdition(matchId: number): Promise<number | null>;
  /** The Discord server the edition works in, when it has one. */
  guildOfEdition(editionId: number): Promise<string | null | undefined>;
  /** Finished matches without a video, with who was assigned to stream each. */
  matchesAwaitingVod(since: Date): Promise<Array<{ matchId: number; streamerIds: number[]; endedAt: Date }>>;
  teamNames(teamIds: number[]): Promise<Map<number, string>>;
  teamEdition(teamId: number): Promise<number | null>;
  /** Teams each user plays in, across editions. */
  teamsOfUsers(userIds: number[]): Promise<Map<number, number[]>>;
  /** Who took part in an edition. */
  participants(editionId: number): Promise<{
    teamIds: number[]; playerUserIds: number[]; playingUserIds: number[]; staffUserIds: number[];
  }>;
  pool(mappoolId: number): Promise<{ edition_id: number; published: boolean } | undefined>;
  publishedPools(editionIds: number[]): Promise<Array<{ id: number; name: string; edition_id: number }>>;
};
