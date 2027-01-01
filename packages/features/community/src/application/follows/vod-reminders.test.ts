import { describe, expect, it, vi } from 'vitest';
import type { CommunitySources } from '../../domain/sources.js';
import type { FollowStore } from '../../stores.js';
import { remindMissingVods } from './vod-reminders.js';

const now = new Date('2027-01-01T12:00:00Z');
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);

function run(matches: Array<{ matchId: number; streamerIds: number[]; endedAt: Date }>, states: unknown[] = []) {
  const follows = { allStates: async () => states, saveState: vi.fn() };
  const sources = {
    matchesAwaitingVod: async () => matches,
    fixtures: async (_teams: number[], ids: number[]) => ({
      matches: ids.map((id) => ({
        id, edition_id: 1, home_team_id: null, away_team_id: null, winner_team_id: null, status: 'completed',
        scheduledAt: null, endedAt: ago(3), lobbyScheduledAt: null, lobbyName: 'M', result: {},
      })),
      lobbies: [], playedLobbyIds: [],
    }),
    editions: async () => [{ id: 1, status: 'active', tournament_id: 1, name: 'E' }],
    tournaments: async () => [{ id: 1, name: 'Cup', settings: {} }],
    teamNames: async () => new Map(),
    people: async () => [{ id: 7, discordId: 'd7' }],
  };
  const send = vi.fn(async () => {});
  const done = remindMissingVods(
    { follows: follows as unknown as FollowStore }, sources as unknown as CommunitySources, send, now,
  );
  return { done, send, follows };
}

describe('remindMissingVods', () => {
  it('asks the main streamer once, after two hours', async () => {
    const first = run([{ matchId: 5, streamerIds: [7, 8], endedAt: ago(3) }]);
    expect(await first.done).toEqual({ sent: 1 });
    expect(first.follows.saveState).toHaveBeenCalledWith(7, 'vod:5', expect.anything());
    const again = run([{ matchId: 5, streamerIds: [7], endedAt: ago(3) }], [{ user_id: 7, itemKey: 'vod:5' }]);
    expect(await again.done).toEqual({ sent: 0 });
  });

  it('asks nobody for a match without a streamer, or just finished', async () => {
    const { done, send } = run([
      { matchId: 5, streamerIds: [], endedAt: ago(3) }, { matchId: 6, streamerIds: [7], endedAt: ago(1) },
    ]);
    expect(await done).toEqual({ sent: 0 });
    expect(send).not.toHaveBeenCalled();
  });
});
