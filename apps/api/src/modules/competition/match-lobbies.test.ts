import { describe, expect, it } from 'vitest';
import { lobbiesOfMatches, matchesStaffedBy } from './match-lobbies.js';

const matches = [{ id: 1, lobby_id: 10 }, { id: 2, lobby_id: 20 }, { id: 3, lobby_id: 30 }, { id: 4, lobby_id: null }];
const lobbies = [
  { id: 10, settings: { referee_ids: [7] } },
  { id: 20, settings: { caster_id: 7 } },
  { id: 30, settings: { referee_ids: [8] } },
  { id: 40, settings: { streamer_ids: ['7'] } },
];

describe('match lobbies', () => {
  it('returns only the lobbies of the requested matches', () => {
    expect(lobbiesOfMatches(lobbies, matches, ['1', '4']).map((lobby) => lobby.id)).toEqual([10]);
  });

  it('finds the matches a user works on, in any role', () => {
    expect(matchesStaffedBy(matches, lobbies, '7').map((match) => match.id)).toEqual([1, 2]);
  });
});
