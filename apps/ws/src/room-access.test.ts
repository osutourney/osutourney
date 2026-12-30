import { describe, expect, it, vi } from 'vitest';
import { mayJoin, mayLeave, showsViewers, type RoomSubject } from './room-access.js';

const access = (allowed = true) => ({
  apiKeyMayJoinEdition: vi.fn(async () => allowed),
  userMayFollowTeam: vi.fn(async () => allowed),
});
const key: RoomSubject<string> = { kind: 'api-key', key: 'k' };
const user: RoomSubject<string> = { kind: 'user', userId: 5 };
const guest: RoomSubject<string> = { kind: 'guest' };

describe('room access', () => {
  it('opens what the public site shows live to guests and users', async () => {
    for (const room of ['edition:1', 'lobby:2', 'match:3', 'bracket-node:4', 'round:5', 'mappool:6']) {
      expect(await mayJoin(access(false), guest, room)).toBe(true);
      expect(await mayJoin(access(false), user, room)).toBe(true);
    }
    expect(await mayJoin(access(), { kind: 'unknown' }, 'edition:1')).toBe(false);
  });

  it('keeps team rooms for the team and the staff', async () => {
    const port = access(false);
    expect(await mayJoin(port, user, 'team-sheet:3')).toBe(false);
    expect(port.userMayFollowTeam).toHaveBeenCalledWith(5, 'sheet', 3);
    expect(await mayJoin(access(), user, 'team-workspace:3')).toBe(true);
    expect(await mayJoin(access(), guest, 'team:3')).toBe(false);
  });

  it('gives a user only their own room and nothing unnamed', async () => {
    expect(await mayJoin(access(), user, 'user:5')).toBe(true);
    expect(await mayJoin(access(), user, 'user:6')).toBe(false);
    expect(await mayJoin(access(), user, 'staff:1')).toBe(false);
  });

  it('asks whether the API key covers the edition', async () => {
    const port = access(false);
    expect(await mayJoin(port, key, 'edition:7')).toBe(false);
    expect(port.apiKeyMayJoinEdition).toHaveBeenCalledWith('k', 7);
    expect(await mayJoin(access(), key, 'lobby:7')).toBe(false);
  });

  it('lists viewers only where the team or its staff are', () => {
    expect(showsViewers('team-sheet:3')).toBe(true);
    expect(showsViewers('lobby:3')).toBe(false);
    expect(showsViewers('edition:3')).toBe(false);
    expect(mayLeave(guest)).toBe(true);
  });
});
