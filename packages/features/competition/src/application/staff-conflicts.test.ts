import { describe, expect, it } from 'vitest';
import { staffConflicts } from './staff-conflicts.js';

const lobby = (id: number, time: string | null, settings: Record<string, unknown>) => ({
  id, name: `L${id}`, scheduledAt: time ? new Date(`2027-01-02T${time}:00Z`) : null, settings,
});

describe('staffConflicts', () => {
  it('finds one person in two overlapping lobbies, whatever the role', () => {
    expect(staffConflicts([
      lobby(1, '18:00', { referee_ids: [7] }), lobby(2, '18:30', { caster_ids: [7, 8] }),
    ])).toEqual([
      { lobby_id: 1, user_id: 7, others: ['L2'] }, { lobby_id: 2, user_id: 7, others: ['L1'] },
    ]);
  });

  it('is quiet an hour apart, without a time, and for two roles in one lobby', () => {
    expect(staffConflicts([
      lobby(1, '18:00', { referee_id: 7, streamer_id: 7 }), lobby(2, '19:00', { referee_ids: [7] }),
      lobby(3, null, { referee_ids: [7] }),
    ])).toEqual([]);
  });
});
