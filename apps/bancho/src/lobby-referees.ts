import { listUsers } from '@osutourney/identity';
import type { Database } from '@osutourney/database';
import { listLobbyRefereeContacts, StaffCapability, staffHasCapability, type StaffRole } from '@osutourney/roster';
import { lobbyList, readLobbySettings } from '@osutourney/contracts/lobby-settings';

export type LobbyReferee = {
  userId: number;
  osuId: string;
  username: string;
  discordId: string | null;
  /** Put on this lobby, not only staff of the edition. */
  assigned: boolean;
};

export function assignedRefereeIds(settings: unknown): number[] {
  const list = lobbyList(settings, 'referee_ids') ?? [readLobbySettings(settings).referee_id];
  return list.filter((id): id is number => typeof id === 'number');
}

/** Who may run the room of a lobby: its referees first, then staff who can change scores. */
export async function listLobbyReferees(
  db: Database, editionId: number, settings: unknown,
): Promise<LobbyReferee[]> {
  const ids = assignedRefereeIds(settings);
  const { assigned, staff } = await listLobbyRefereeContacts(db, editionId, ids, listUsers);
  const referees = staff.filter((row) =>
    staffHasCapability(row.roles as StaffRole[], StaffCapability.ModifyScores));
  const byUser = new Map<number, LobbyReferee>();
  for (const [rows, isAssigned] of [[assigned, true], [referees, false]] as const) {
    for (const row of rows) {
      if (!row.osuId || byUser.has(row.userId)) continue;
      byUser.set(row.userId, {
        userId: row.userId, osuId: row.osuId, username: row.username,
        discordId: row.discordId, assigned: isAssigned,
      });
    }
  }
  return [...byUser.values()];
}
