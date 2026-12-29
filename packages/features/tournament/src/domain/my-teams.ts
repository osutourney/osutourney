export type MyTeamRow = {
  team: { id: number; name: string; logoUrl: string | null; captain_id: number | null };
  edition: {
    id: number; name: string; status: string; gamemode: string | null;
    teamSize: number | null; minRank: number | null; maxRank: number | null;
  };
  tournament: { id: number; name: string };
};

export interface MyTeamsReader {
  /** Newest edition first. */
  teamsOfUser(userId: number): Promise<MyTeamRow[]>;
}
