/** The matches and qualifier lobbies that concern a set of teams or matches, as followers see them. */
import type { CommunitySources } from '../../domain/sources.js';
import { lobbyList } from '@osutourney/contracts/lobby-settings';

export type FollowItem = {
  /** `match:<id>`, or `lobby:<id>` for a qualifier lobby. */
  key: string;
  scheduledAt: Date | null;
  endedAt: Date | null;
  finished: boolean;
  cancelled: boolean;
  teamIds: number[];
  matchup: string;
  editionId: number;
  tournamentId: number;
  tournamentSettings: unknown;
  editionName: string;
};

/** Editions the public cannot see, or that nobody waits on any more. */
const SILENT = ['draft', 'archived'];

export async function itemsFor(sources: CommunitySources, teamIds: number[], matchIds: number[]): Promise<FollowItem[]> {
  if (!teamIds.length && !matchIds.length) return [];
  const { matches, lobbies, playedLobbyIds } = await sources.fixtures(teamIds, matchIds);
  const editions = new Map((await sources.editions([...new Set([...matches, ...lobbies].map((row) => row.edition_id))]))
    .filter((row) => !SILENT.includes(row.status))
    .map((row) => [row.id, row]));
  const tournaments = new Map(
    (await sources.tournaments([...new Set([...editions.values()].map((row) => row.tournament_id))]))
      .map((row) => [row.id, row]),
  );
  const names = await sources.teamNames([...new Set(matches.flatMap((match) =>
    [match.home_team_id, match.away_team_id].filter((id): id is number => id != null)))]);
  const place = (editionId: number) => {
    const edition = editions.get(editionId);
    const tournament = edition && tournaments.get(edition.tournament_id);
    return edition && tournament ? {
      editionId,
      tournamentId: tournament.id,
      tournamentSettings: tournament.settings,
      editionName: `${tournament.name} · ${edition.name}`,
    } : null;
  };

  const items: FollowItem[] = matches.flatMap((match) => {
    const where = place(match.edition_id);
    if (!where) return [];
    return [{
      ...where,
      key: `match:${match.id}`,
      scheduledAt: match.scheduledAt ?? match.lobbyScheduledAt,
      endedAt: match.endedAt,
      finished: match.status === 'completed' || match.winner_team_id != null,
      cancelled: match.status === 'cancelled',
      teamIds: [match.home_team_id, match.away_team_id].filter((id): id is number => id != null),
      matchup: match.home_team_id != null && match.away_team_id != null
        ? `${names.get(match.home_team_id) ?? '?'} vs ${names.get(match.away_team_id) ?? '?'}`
        : match.lobbyName ?? `#${match.id}`,
    }];
  });
  // A lobby with matches of its own is told through them.
  const played = new Set(playedLobbyIds);
  for (const lobby of lobbies) {
    const where = place(lobby.edition_id);
    if (!where || played.has(lobby.id)) continue;
    items.push({
      ...where,
      key: `lobby:${lobby.id}`,
      scheduledAt: lobby.scheduledAt,
      endedAt: lobby.endedAt,
      finished: lobby.endedAt != null,
      cancelled: lobby.status === 'cancelled',
      teamIds: (lobbyList(lobby.settings, 'team_ids') ?? []).map(Number),
      matchup: lobby.name,
    });
  }
  return items;
}

/** Which of these items are still there. */
export async function existingItems(sources: CommunitySources, keys: string[]): Promise<Set<string>> {
  const ids = (prefix: string) => keys.filter((key) => key.startsWith(prefix)).map((key) => Number(key.slice(prefix.length)));
  const found = await sources.existingFixtures(ids('match:'), ids('lobby:'));
  return new Set([...found.matchIds.map((id) => `match:${id}`), ...found.lobbyIds.map((id) => `lobby:${id}`)]);
}
