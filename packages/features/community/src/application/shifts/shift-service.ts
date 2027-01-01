/** What staff answer from the buttons of a notice. */
import type { CommunityStore } from '../../stores.js';
import type { ShiftSources } from './shift-sources.js';

export type ShiftInfo = { editionId: number; role: string; lobbyId: number; lobbyName: string; at: Date | null };
export type ShiftAnswer = (ShiftInfo & { result: 'confirmed' | 'released' | 'taken' }) | { result: 'gone' };

export class StaffShiftService {
  constructor(private readonly store: CommunityStore, private readonly sources: ShiftSources) {}

  /** The place, while its match is still to be played. */
  async info(shiftId: number): Promise<ShiftInfo | undefined> {
    const row = await this.store.shifts.shift(shiftId);
    if (!row) return undefined;
    const lobby = (await this.sources.lobbies(new Date())).find((item) => item.id === row.lobby_id);
    return lobby
      ? { editionId: lobby.editionId, role: row.role, lobbyId: lobby.id, lobbyName: lobby.name, at: lobby.scheduledAt }
      : undefined;
  }

  /** "I can" or "I can't", from the person who holds the place. */
  async answer(shiftId: number, userId: number, yes: boolean): Promise<ShiftAnswer> {
    const row = await this.store.shifts.shift(shiftId);
    const info = await this.info(shiftId);
    if (!row || !info || row.user_id !== userId || !['assigned', 'asked', 'confirmed'].includes(row.state)) return { result: 'gone' };
    const key = { lobby_id: row.lobby_id, user_id: row.user_id, role: row.role };
    if (yes) {
      await this.store.shifts.saveShift(key, { state: 'confirmed' });
      return { ...info, result: 'confirmed' };
    }
    // Marked before leaving, so the sweep never sees a place left without knowing why.
    await this.store.shifts.saveShift(key, { state: 'open' });
    await this.sources.setLobbyStaff(row.lobby_id, row.role, userId, 'leave');
    await this.sources.audit('lobby.staff_release', row.lobby_id, userId, row.role);
    return { ...info, result: 'released' };
  }

  /** The first to ask gets it. Whether they may is for the caller to check. */
  async take(shiftId: number, userId: number): Promise<ShiftAnswer> {
    const info = await this.info(shiftId);
    const claimed = info && await this.store.shifts.claimShift(shiftId);
    if (!info || !claimed) return { result: 'gone' };
    await this.sources.setLobbyStaff(info.lobbyId, info.role, userId, 'join');
    await this.sources.audit('lobby.staff_take', info.lobbyId, userId, info.role);
    return { ...info, result: 'taken' };
  }
}
