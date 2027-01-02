/** What the results announcement of a match reads and writes. */
import type { AnnouncementSlot, AnnouncementState } from '@osutourney/contracts/match-announcement';
import type { StaffRole } from '@osutourney/rules/match-report';

export type AnnouncementUser = {
  id: number;
  username: string;
  avatarUrl: string | null;
  discordId: string | null;
};

export type AnnouncementData = {
  match: {
    id: number; edition_id: number; status: string; bestOf: number | null; winner_team_id: number | null;
    home_team_id: number | null; away_team_id: number | null; result: unknown; scheduledAt: Date | null;
    endedAt: Date | null;
  };
  lobby: { externalId: string | null; settings: unknown; scheduledAt: Date | null } | null;
  edition: { id: number; name: string; shortName: string | null; status: string; settings: unknown };
  tournament: { id: number; name: string; shortName: string; logoUrl: string | null; settings: unknown };
  guildId: string | null;
  roundName: string | null;
  nodeIndex: number | null;
  home: string | null;
  away: string | null;
  games: Array<{ index: number; team_id: number | null; score: number; slot: string | null; beatmap_id: number | null }>;
  /** Rows of the drafted pool, to name a pick that only has its beatmap. */
  pool: Array<{ id: number; slot: string | null }>;
  staff: Array<{ role: StaffRole; user: AnnouncementUser }>;
  /** The best individual score recorded, with who made it. */
  topScore: { player: string; score: number; slot: string | null } | null;
  /** Where the winner goes in an elimination bracket; `null` outside one. */
  bracket: { final: boolean; nextStage: string | null } | null;
  /** Discord accounts of both teams, to remind them. */
  playerDiscordIds: string[];
};

export type DiscordPerson = { name: string; avatarUrl: string | null };

export type AnnouncementPorts = {
  read(matchId: number): Promise<AnnouncementData | null>;
  /** How someone shows on Discord; `null` when it cannot be known. */
  profile(discordId: string): Promise<DiscordPerson | null>;
  /** The bot, who speaks for the autoreferee. */
  botProfile(): Promise<DiscordPerson | null>;
  /** Keeps the other keys of the match result. */
  saveState(matchId: number, slot: AnnouncementSlot, state: AnnouncementState): Promise<unknown>;
};

export type AutopostPorts = AnnouncementPorts & {
  /** Matches that moved lately: played now, just ended or with a card still open. */
  recentMatches(since: Date): Promise<number[]>;
};
