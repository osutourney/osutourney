import { describe, expect, it } from 'vitest';
import { buildScreeningQueueItems, groupScreeningQueue, screeningQueueTab } from './screening-queue.js';

describe('screening queue', () => {
  const players = [
    { id: 1, username: 'a' },
    { id: 2, username: 'b' },
    { id: 3, username: 'c' },
    { id: 4, username: 'd' },
  ];
  const screenings = [
    { player_id: 2, status: 'approved' },
    { player_id: 3, status: 'rejected', appealStatus: 'open' },
    { player_id: 4, status: 'pending' },
  ];
  const items = buildScreeningQueueItems(players, screenings);

  it('treats a player without screening as pending', () => {
    expect(items[0]).toMatchObject({ status: 'pending', screening: null });
  });

  it('groups items into pending, reviewed and appeals', () => {
    const queue = groupScreeningQueue(items);
    expect(queue.pending.map((i) => i.playerId)).toEqual(['1', '4']);
    expect(queue.reviewed.map((i) => i.playerId)).toEqual(['2', '3']);
    expect(queue.appeals.map((i) => i.playerId)).toEqual(['3']);
  });

  it('applies the search predicate to every tab', () => {
    const queue = groupScreeningQueue(items, (i) => i.playerId === '3');
    expect(queue.pending).toEqual([]);
    expect(queue.reviewed).toHaveLength(1);
  });

  it('falls back to pending for unknown tabs', () => {
    expect(screeningQueueTab('x')).toBe('pending');
    expect(screeningQueueTab('appeals')).toBe('appeals');
  });
});
