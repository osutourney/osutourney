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
  tournamentSettings: unknown;
  /** Where staff are asked to cover a place; `null` when the host set no channel. */
  channelId: string | null;
  hostUserIds: number[];
};

export type ShiftSources = {
  /** Lobbies to be played of editions still running, including those that started after `since`. */
  lobbies(since: Date): Promise<ShiftLobby[]>;
  editions(editionIds: number[]): Promise<ShiftEdition[]>;
  people(userIds: number[]): Promise<Array<{ id: number; username: string; discordId: string | null }>>;
  setLobbyStaff(lobbyId: number, role: string, userId: number, mode: 'join' | 'leave'): Promise<void>;
  audit(action: string, lobbyId: number, userId: number, role: string): Promise<void>;
};
