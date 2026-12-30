import type {
  AvailabilityRecord,
  BracketNodeRecord,
  BracketRecord,
  DivisionRecord,
  EditionRecord,
  LobbyRecord,
  LobbyScoreRecord,
  MatchRecord,
  MatchScoreRecord,
  OsuPlayerRecord,
  RosterPlayerRecord,
  RoundRecord,
  TeamRecord,
} from './competition-records.js';

export type NewRound = Pick<RoundRecord, 'division_id' | 'index' | 'name' | 'settings'>;
export type NewBracket = Pick<BracketRecord, 'name' | 'type' | 'state' | 'division_id'>
  & Partial<Pick<BracketRecord, 'phase_id'>>;
export type NewBracketNode = Pick<BracketNodeRecord, 'bracket_id' | 'round_id' | 'index' | 'state'>;
export type NewLobby = Pick<LobbyRecord, 'edition_id' | 'round_id' | 'name' | 'status' | 'settings'>
  & { scheduledAt?: Date };
export type NewMatch = Pick<MatchRecord,
  'round_id' | 'bracket_node_id' | 'lobby_id' | 'home_team_id' | 'away_team_id' | 'status' | 'result'>
  & { edition_id: number };

/** `updatedAt` is written only when given. */
type Patch<Row> = Partial<Row> & { updatedAt?: Date };

/** Lists come in no particular order unless the method says otherwise. */
export interface CompetitionStore {
  /** Runs `work` while nobody else changes the rounds of the division. */
  withDivisionLock?<T>(divisionId: number, work: (store: CompetitionStore) => Promise<T>): Promise<T>;
  findEdition(id: number): Promise<EditionRecord | null>;
  listActiveEditions(): Promise<EditionRecord[]>;
  findGuildId(editionId: number): Promise<string | null>;
  /** Edition of a legacy phase. */
  findPhaseEditionId(phaseId: number): Promise<number | null>;

  findDivision(id: number): Promise<DivisionRecord | null>;
  /** Ordered by id. */
  listDivisions(editionId: number): Promise<DivisionRecord[]>;

  /** The round and the edition it belongs to through its division and, in legacy data, its phase. */
  findRound(id: number): Promise<
    { round: RoundRecord; divisionEditionId: number | null; phaseEditionId: number | null } | null
  >;
  /** `index`: by round index. `phase`: by phase index, then round index. */
  listEditionRounds(editionId: number, order?: 'index' | 'phase'): Promise<RoundRecord[]>;
  /** Ordered by index. */
  listDivisionRounds(divisionId: number): Promise<RoundRecord[]>;
  listRounds(ids: number[]): Promise<RoundRecord[]>;
  insertRound(round: NewRound): Promise<void>;
  updateRound(id: number, patch: Patch<RoundRecord>): Promise<void>;
  /** Merges the keys into the stored settings, keeping what was saved at the same time. */
  mergeRoundSettings(id: number, values: Record<string, unknown>): Promise<void>;
  deleteRound(id: number): Promise<void>;
  /** Legacy pools linked to a round through the pool itself. */
  listRoundPools(roundIds: number[]): Promise<Array<{ id: number; round_id: number | null }>>;

  findBracket(id: number): Promise<BracketRecord | null>;
  /** First bracket of that name in the division or legacy phase. */
  findBracketByName(scope: { division_id: number } | { phase_id: number }, name: string): Promise<BracketRecord | null>;
  /** Ordered by id. */
  listDivisionBrackets(divisionId: number): Promise<BracketRecord[]>;
  insertBracket(bracket: NewBracket): Promise<BracketRecord | null>;
  updateBracket(id: number, patch: Patch<BracketRecord>): Promise<void>;
  deleteBracket(id: number): Promise<void>;

  findNode(id: number): Promise<BracketNodeRecord | null>;
  /** Ordered by index. */
  listNodes(bracketIds: number[]): Promise<BracketNodeRecord[]>;
  listNodesByIds(ids: number[]): Promise<BracketNodeRecord[]>;
  /** Brackets with a match in the round, one entry per node. */
  listRoundBrackets(roundId: number): Promise<Array<{ bracket_id: number; type: string }>>;
  insertNodes(nodes: NewBracketNode[]): Promise<BracketNodeRecord[]>;
  updateNode(id: number, patch: Patch<BracketNodeRecord>): Promise<void>;

  listEditionLobbies(editionId: number): Promise<LobbyRecord[]>;
  listLobbiesOfRounds(roundIds: number[]): Promise<LobbyRecord[]>;
  listLobbies(ids: number[]): Promise<LobbyRecord[]>;
  /** Lobbies of the round that are not closed, oldest first. */
  listOpenRoundLobbies(roundId: number): Promise<LobbyRecord[]>;
  insertLobby(lobby: NewLobby): Promise<LobbyRecord | null>;
  /** `settings` keys are added to the stored ones. */
  updateLobby(id: number, patch: Patch<LobbyRecord>): Promise<void>;
  deleteLobbies(ids: number[]): Promise<void>;

  findMatch(id: number): Promise<MatchRecord | null>;
  listRoundMatches(roundId: number): Promise<MatchRecord[]>;
  listNodeMatches(nodeIds: number[]): Promise<MatchRecord[]>;
  insertMatch(match: NewMatch): Promise<void>;
  updateMatchesOfLobby(lobbyId: number, patch: Patch<MatchRecord>): Promise<void>;
  deleteNodeMatches(nodeIds: number[]): Promise<void>;
  /** Writes onto the node's lobbies and matches the teams that reached it. */
  syncNodeTeams(nodeId: number): Promise<void>;

  listTeams(editionId: number): Promise<TeamRecord[]>;
  /** Ordered by id. */
  listRosterPlayers(editionId: number, teamIds: number[], excludedStatuses: string[]): Promise<RosterPlayerRecord[]>;
  /** Players of the edition whose account is linked to osu!. */
  listOsuPlayers(editionId: number): Promise<OsuPlayerRecord[]>;
  listAvailabilities(editionId: number, userIds: number[]): Promise<AvailabilityRecord[]>;

  listScoresOfRoundLobbies(roundIds: number[]): Promise<LobbyScoreRecord[]>;
  listMatchScores(matchIds: number[]): Promise<MatchScoreRecord[]>;

  /** Runs `work` in one transaction, alone for that scope and key. */
  withLock<T>(
    scope: 'edition-bracket' | 'group-stage',
    key: number,
    work: (store: CompetitionStore) => Promise<T>,
  ): Promise<T>;
}
