export type ShiftLobby = {
  id: number;
  editionId: number;
  name: string;
  scheduledAt: Date | null;
  staff: Array<{ userId: number; role: string }>;
};

export type ShiftEdition = {
  id: number;
  name: string;
  status: string;
  settings: unknown;
  tournamentSettings: unknown;
};

export type ShiftSources = {
  /** Lobbies to be played of those editions, including those that started after `since`. */
  lobbies(editionIds: number[], since: Date): Promise<ShiftLobby[]>;
  /** Editions of tournaments that have a Discord server, whatever their status. */
  editions(): Promise<ShiftEdition[]>;
  staff(editionIds: number[]): Promise<Array<{ editionId: number; userId: number; roles: unknown }>>;
  people(userIds: number[]): Promise<Array<{ id: number; username: string; discordId: string | null }>>;
  /** Through the use case of the module that owns lobbies, which also audits it. */
  setLobbyStaff(lobbyId: number, role: string, userId: number, mode: 'join' | 'leave'): Promise<void>;
};
