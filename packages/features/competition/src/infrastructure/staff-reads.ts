import { lobbyList, readLobbySettings } from '@osutourney/contracts/lobby-settings';
import { readMatchMeta } from '@osutourney/contracts/match-meta';
import type { Database } from '@osutourney/database';
import { lobbies, matches } from '@osutourney/database/competition';
import { and, eq, gte, isNotNull, ne, notInArray } from 'drizzle-orm';

const streamerIdsOf = (settings: unknown) =>
  (lobbyList(settings, 'streamer_ids') ?? [readLobbySettings(settings).streamer_id])
    .map(Number).filter((id) => Number.isFinite(id) && id > 0);

/** Matches played since then (not forfeits) with no video yet, with their assigned streamers. */
export async function listMatchesAwaitingVod(db: Database, since: Date) {
  const rows = await db.select({
    id: matches.id, endedAt: matches.endedAt, result: matches.result, settings: lobbies.settings,
  }).from(matches)
    .innerJoin(lobbies, eq(lobbies.id, matches.lobby_id))
    .where(and(eq(matches.status, 'completed'), gte(matches.endedAt, since), ne(lobbies.status, 'forfeit')));
  return rows.flatMap((row) => {
    const streamerIds = streamerIdsOf(row.settings);
    if (!row.endedAt || !streamerIds.length || readMatchMeta(row.result).vodUrl) return [];
    return [{ matchId: row.id, streamerIds, endedAt: row.endedAt }];
  });
}

/** Lobbies of an edition that still have to be played, with their time. */
export function listStaffedLobbies(db: Database, editionId: number) {
  return db.select({ id: lobbies.id, name: lobbies.name, scheduledAt: lobbies.scheduledAt, settings: lobbies.settings })
    .from(lobbies)
    .where(and(
      eq(lobbies.edition_id, editionId), isNotNull(lobbies.scheduledAt),
      notInArray(lobbies.status, ['closed', 'completed', 'finished', 'forfeit', 'cancelled']),
    ));
}
