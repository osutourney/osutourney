import { describe, expect, it } from 'vitest';
import { addedLobbyStaff } from '../domain/index.js';

describe('addedLobbyStaff', () => {
  it('reports only who was not in the role already', () => {
    expect(addedLobbyStaff(
      { referee_ids: [1], referee_id: 1 },
      { referee_ids: [1, 2], referee_id: 1, streamer_id: 1 },
    )).toEqual([{ role: 'referee', userId: 2 }, { role: 'streamer', userId: 1 }]);
  });

  it('ignores settings that name no staff', () => {
    expect(addedLobbyStaff({}, { bracket_node_id: 4 })).toEqual([]);
  });
});
