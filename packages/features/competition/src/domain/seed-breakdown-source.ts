import type { SeedPlayerInfo } from './seed-breakdown.js';

export type SeedRoundRow = {
  round: { id: number; name: string; index: number; settings: unknown };
  division: { id: number; name: string } | null;
};

export type SeedPoolMap = {
  round_id: number | null;
  mappool_id: number;
  osuBeatmapId: number;
  slot: string;
  title: string | null;
  artist: string | null;
  difficulty: string | null;
};

/** What the seed breakdown needs to read, whoever stores it. */
export interface SeedBreakdownSource {
  editionRows(editionId: number): Promise<{
    roundRows: SeedRoundRow[];
    teamRows: Array<{ id: number; name: string; logoUrl: string | null; countries: unknown; seed: number | null }>;
    /** Ordered by player id. */
    playerRows: Array<SeedPlayerInfo & { team_id: number | null }>;
    /** Ordered as the pool shows them. */
    poolRows: SeedPoolMap[];
  }>;
  resultRows(editionId: number, roundIds: number[]): Promise<{
    lobbyRows: Array<{ id: number; round_id: number | null; settings: unknown }>;
    scoreRows: Array<{ lobby_id: number | null; index: number; team_id: number | null; score: number; details: unknown }>;
    playerScoreRows: Array<{ lobby_id: number | null; index: number; osu_id: string | null; score: number; details: unknown }>;
  }>;
}
