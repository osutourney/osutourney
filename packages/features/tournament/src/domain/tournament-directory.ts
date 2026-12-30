/** What the public directory reads, independent of how it is stored. */

export type TournamentRecord = {
  id: number;
  main_guild_id: string | null;
  name: string;
  shortName: string;
  description: string | null;
  logoUrl: string | null;
  rules: unknown;
  settings: unknown;
  active: boolean;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DirectoryEditionRecord = {
  id: number;
  tournament_id: number;
  index: number;
  name: string;
  status: string;
  gamemode: string;
  teamSize: number;
  minRank: number | null;
  maxRank: number | null;
  countries: unknown;
  portal: unknown;
  settings: unknown;
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
  startsAt: Date | null;
  endsAt: Date | null;
};

export type CardRoundRecord = { edition_id: number; name: string; settings: unknown };

export type CardStaffRecord = {
  edition_id: number;
  user_id: number;
  roles: unknown;
  username: string;
  avatarUrl: string | null;
};

export interface TournamentDirectoryReader {
  /**
   * Active tournaments with at least one edition that is not a draft, ordered by name.
   * `name` matches any part of it, ignoring case.
   */
  listPublicTournaments(filter: { guild_id?: string; name?: string }): Promise<TournamentRecord[]>;
  listTournaments(ids: number[]): Promise<TournamentRecord[]>;
  listEditions(tournamentIds: number[], options: { includeDrafts: boolean }): Promise<DirectoryEditionRecord[]>;
  /** The tournament of each of these editions. */
  listEditionOwners(editionIds: number[]): Promise<Array<{ id: number; tournament_id: number }>>;
  countByEdition(kind: 'players' | 'teams' | 'matches', editionIds: number[]): Promise<Map<number, number>>;
  matchActivity(editionIds: number[]): Promise<Map<number, { finished: number; live: number; nextAt: Date | null }>>;
  /** Ordered by round index. */
  listEditionRounds(editionIds: number[]): Promise<CardRoundRecord[]>;
  listActiveStaff(editionIds: number[]): Promise<CardStaffRecord[]>;
  listStaffInvolvement(userId: number): Promise<Array<{ edition_id: number; roles: unknown }>>;
  listPlayerInvolvement(userId: number): Promise<Array<{ edition_id: number }>>;
}
