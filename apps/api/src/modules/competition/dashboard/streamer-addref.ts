import { enqueueBanchoAddref } from '@osutourney/bancho-bot';
import { lobbyList, readLobbySettings } from '@osutourney/contracts/lobby-settings';
import { banchoIrcQueue } from '../competition-runtime.js';

const CLOSED = ['closed', 'completed', 'finished', 'forfeit', 'cancelled'];

type Lobby = { id?: unknown; externalId?: unknown; status?: unknown; settings?: unknown };

/** The bot can only make someone a referee of a room it runs and that is still open. */
export function canAddrefInLobby(lobby: Lobby): boolean {
  return readLobbySettings(lobby.settings).autorefereeEnabled === true
    && typeof lobby.externalId === 'string' && lobby.externalId !== ''
    && !CLOSED.includes(String(lobby.status));
}

export function lobbyStreamerIds(lobby: Lobby): number[] {
  const list = lobbyList(lobby.settings, 'streamer_ids') ?? [readLobbySettings(lobby.settings).streamer_id];
  return list.map(Number).filter((id) => Number.isFinite(id) && id > 0);
}

/** Queues `!mp addref` for those streamers; returns how many were queued. */
export async function addrefStreamers(
  lobby: Lobby,
  userIds: number[],
  users: (ids: number[]) => Promise<Array<{ osuId: string | null }>>,
): Promise<number> {
  if (!canAddrefInLobby(lobby) || userIds.length === 0) return 0;
  const rows = await users(userIds);
  const osuIds = rows.flatMap((row) => (row.osuId ? [row.osuId] : []));
  for (const osuId of osuIds) {
    await enqueueBanchoAddref(banchoIrcQueue, Number(lobby.id), { externalId: String(lobby.externalId), osuId });
  }
  return osuIds.length;
}
