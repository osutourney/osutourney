import { lobbyList, readLobbySettings } from '@osutourney/contracts/lobby-settings';
import type { StaffConflict } from '@osutourney/contracts/competition';

/** A match is taken to last this long: closer starts cannot be covered by one person. */
const MATCH_MS = 60 * 60_000;
const ROLES = ['referee', 'streamer', 'caster'] as const;

type StaffedLobby = { id: number; name: string; scheduledAt: Date | null; settings: unknown };

function staffOf(settings: unknown): Set<number> {
  const read = readLobbySettings(settings);
  return new Set(ROLES
    .flatMap((role) => lobbyList(settings, `${role}_ids`) ?? [read[`${role}_id`]])
    .map(Number).filter((id) => Number.isFinite(id) && id > 0));
}

/** Per lobby, who is also assigned to another one that overlaps it, in any role. */
export function staffConflicts(lobbies: StaffedLobby[]): StaffConflict[] {
  const timed = lobbies.flatMap((lobby) => (lobby.scheduledAt
    ? [{ ...lobby, at: lobby.scheduledAt.getTime(), staff: staffOf(lobby.settings) }]
    : []));
  return timed.flatMap((lobby) => {
    const near = timed.filter((other) => other.id !== lobby.id && Math.abs(other.at - lobby.at) < MATCH_MS);
    return [...lobby.staff].flatMap((userId) => {
      const others = near.filter((other) => other.staff.has(userId)).map((other) => other.name);
      return others.length ? [{ lobby_id: lobby.id, user_id: userId, others }] : [];
    });
  });
}
