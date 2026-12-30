import { describe, expect, it, vi } from 'vitest';
import { mayJoin, mayLeave, type RoomSubject } from './room-access.js';

const access = (allowed = true) => ({ apiKeyMayJoinEdition: vi.fn(async () => allowed) });
const key: RoomSubject<string> = { kind: 'api-key', key: 'k' };

describe('room access', () => {
  it('lets a signed-in user into any room', async () => {
    for (const room of ['edition:1', 'lobby:2', 'team-sheet:3']) {
      expect(await mayJoin(access(), { kind: 'user' }, room)).toBe(true);
      expect(mayLeave({ kind: 'user' }, room)).toBe(true);
    }
  });

  it('keeps guests in edition rooms', async () => {
    expect(await mayJoin(access(), { kind: 'guest' }, 'edition:1')).toBe(true);
    expect(await mayJoin(access(), { kind: 'guest' }, 'lobby:1')).toBe(false);
    expect(mayLeave({ kind: 'guest' }, 'lobby:1')).toBe(false);
    expect(await mayJoin(access(), { kind: 'unknown' }, 'edition:1')).toBe(false);
  });

  it('asks whether the API key covers the edition', async () => {
    const port = access(false);
    expect(await mayJoin(port, key, 'edition:7')).toBe(false);
    expect(port.apiKeyMayJoinEdition).toHaveBeenCalledWith('k', 7);
    expect(await mayJoin(access(), key, 'lobby:7')).toBe(false);
    expect(mayLeave(key, 'edition:7')).toBe(true);
    expect(mayLeave(key, 'lobby:7')).toBe(false);
  });
});
