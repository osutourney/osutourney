import { describe, expect, it } from 'vitest';
import type { CommunityStore, ShiftKey, ShiftRow, ShiftValues } from '../../stores.js';
import { StaffShiftService } from './shift-service.js';
import type { ShiftLobby, ShiftSources } from './shift-sources.js';
import { sweepShifts, type ShiftNotice } from './shift-sweep.js';

const HOUR = 60 * 60_000;
const start = new Date('2027-01-10T18:00:00Z');

/** One lobby with one referee (user 1); user 9 hosts. */
function world(channelId: string | null = 'staff') {
  const rows: ShiftRow[] = [];
  const lobby: ShiftLobby = {
    id: 5, editionId: 1, name: 'Red vs Blue', scheduledAt: new Date(start.getTime() + 48 * HOUR),
    staff: [{ userId: 1, role: 'referee' }],
  };
  let ids = 0;
  const shifts = {
    allShifts: async () => rows.map((row) => ({ ...row })),
    shift: async (id: number) => rows.find((row) => row.id === id),
    async saveShift(key: ShiftKey, values: ShiftValues) {
      let row = rows.find((item) => item.lobby_id === key.lobby_id && item.user_id === key.user_id && item.role === key.role);
      if (!row) {
        row = { id: ++ids, ...key, state: 'assigned', scheduledAt: null, remindedFor: null, createdAt: start, updatedAt: start };
        rows.push(row);
      }
      Object.assign(row, values, { updatedAt: start });
    },
    async deleteShift(id: number) {
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) rows.splice(index, 1);
    },
    async claimShift(id: number) {
      const row = rows.find((item) => item.id === id && ['open', 'posted'].includes(item.state));
      if (row) row.state = 'covered';
      return row;
    },
  };
  const store = { shifts } as unknown as CommunityStore;
  const sources: ShiftSources = {
    lobbies: async () => [{ ...lobby, staff: [...lobby.staff] }],
    editions: async () => [{
      id: 1, name: 'Cup', status: 'active', tournamentSettings: {},
      settings: channelId
        ? { discordSetup: { channels: [{ key: 'staff_announcements', enabled: true, discordChannelId: channelId }] } }
        : {},
    }],
    staff: async () => [{ editionId: 1, userId: 9, roles: ['host'] }],
    people: async (userIds) => userIds.map((id) => ({ id, username: `u${id}`, discordId: `d${id}` })),
    async setLobbyStaff(_lobbyId, role, userId, mode) {
      lobby.staff = lobby.staff.filter((item) => item.userId !== userId || item.role !== role);
      if (mode === 'join') lobby.staff.push({ userId, role });
    },
  };
  const sent: ShiftNotice[] = [];
  const sweep = async (now = start) => {
    sent.length = 0;
    await sweepShifts(store, sources, async (notice) => { sent.push(notice); }, now);
    return sent.map((notice) => `${notice.kind} ${notice.channel}`);
  };
  return { lobby, rows, sent, sweep, service: new StaffShiftService(store, sources) };
}

describe('staff shifts', () => {
  it('says nothing on first sight and asks the staff when the match moves', async () => {
    const { lobby, rows, sweep } = world();
    expect(await sweep()).toEqual([]);
    lobby.scheduledAt = new Date(start.getTime() + 72 * HOUR);
    expect(await sweep()).toEqual(['moved dm:d1']);
    expect(rows[0]!.state).toBe('asked');
    expect(await sweep()).toEqual([]);
  });

  it('asks again and tells the host when nobody answers close to the match', async () => {
    const { lobby, sweep } = world();
    await sweep();
    lobby.scheduledAt = new Date(start.getTime() + 10 * HOUR);
    await sweep();
    const near = new Date(start.getTime() + 9 * HOUR);
    expect(await sweep(near)).toEqual(['reminder dm:d1', 'unanswered dm:d9']);
    expect(await sweep(near)).toEqual([]);
  });

  it('offers a released place in the staff channel to the first who takes it', async () => {
    const { lobby, rows, sweep, service } = world();
    await sweep();
    const shiftId = rows[0]!.id;
    expect((await service.answer(shiftId, 2, false)).result).toBe('gone');
    expect((await service.answer(shiftId, 1, false)).result).toBe('released');
    expect(lobby.staff).toEqual([]);
    expect(await sweep()).toEqual(['vacancy channel:staff']);
    expect((await service.take(shiftId, 2)).result).toBe('taken');
    expect((await service.take(shiftId, 3)).result).toBe('gone');
    expect(await sweep()).toEqual(['covered dm:d9']);
    expect(rows.map((row) => row.user_id)).toEqual([2]);
    expect(await sweep()).toEqual([]);
  });

  it('tells the host when there is no staff channel, also for a place left on the website', async () => {
    const { lobby, sweep } = world(null);
    await sweep();
    lobby.staff = [];
    expect(await sweep()).toEqual(['vacancy dm:d9']);
    expect(await sweep()).toEqual([]);
  });
});

describe('substitutes', () => {
  it('tells who is left on the role instead of posting a vacancy', async () => {
    const { lobby, sweep } = world();
    lobby.staff.push({ userId: 2, role: 'referee' });
    await sweep();
    lobby.staff = lobby.staff.filter((item) => item.userId !== 1);
    expect(await sweep()).toEqual(['backup dm:d2']);
    expect(await sweep()).toEqual([]);
  });
});
