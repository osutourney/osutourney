import { describe, expect, it } from 'vitest';
import {
  aggregateTeamCalendarCells,
  buildUserCalendarCells,
  mergeWeeklySlots,
  teamCellColor,
  weeklyFromRecurrence,
} from './availability-resolve.js';

describe('availability resolve', () => {
  it('merges contiguous same-status weekly slots', () => {
    expect(mergeWeeklySlots([
      { dayOfWeek: 1, startTime: '10:00', endTime: '12:00', status: 'available' },
      { dayOfWeek: 1, startTime: '12:00', endTime: '14:00', status: 'available' },
      { dayOfWeek: 1, startTime: '15:00', endTime: '16:00', status: 'negotiable' },
    ])).toEqual([
      { dayOfWeek: 1, startTime: '10:00', endTime: '14:00', status: 'available' },
      { dayOfWeek: 1, startTime: '15:00', endTime: '16:00', status: 'negotiable' },
    ]);
  });

  it('builds 30m calendar cells for a single day', () => {
    const cells = buildUserCalendarCells({
      from: '2026-11-16',
      to: '2026-11-16',
      viewTimezone: 'UTC',
      userTimezone: 'UTC',
      weekly: [{ dayOfWeek: 1, startTime: '10:00', endTime: '11:00', status: 'available' }],
      overridesByDate: new Map(),
    });
    expect(cells).toHaveLength(48);
    const ten = cells.find((cell) => cell.viewKey === '2026-11-16T10:00');
    const eleven = cells.find((cell) => cell.viewKey === '2026-11-16T11:00');
    expect(ten?.status).toBe('available');
    expect(eleven?.status).toBe('unavailable');
  });

  it('colors team cells from roster coverage', () => {
    expect(teamCellColor({ rosterCount: 4, teamSize: 4, available: 4, negotiable: 0 })).toBe('green');
    expect(teamCellColor({ rosterCount: 4, teamSize: 4, available: 0, negotiable: 0 })).toBe('red');
    expect(teamCellColor({ rosterCount: 6, teamSize: 4, available: 3, negotiable: 1 })).toBe('orange');
  });

  it('aggregates member cells and reads weekly slots from recurrence', () => {
    const weekly = weeklyFromRecurrence({
      weekly: [{ dayOfWeek: 1, startTime: '10:00', endTime: '10:30', status: 'available' }],
    });
    const cells = buildUserCalendarCells({
      from: '2026-11-16',
      to: '2026-11-16',
      viewTimezone: 'UTC',
      userTimezone: 'UTC',
      weekly,
      overridesByDate: new Map(),
    });
    const aggregated = aggregateTeamCalendarCells({
      teamSize: 1,
      memberCells: [{ user_id: 'u1', name: 'A', cells }],
    });
    const ten = aggregated.find((cell) => cell.viewKey === '2026-11-16T10:00');
    expect(ten?.color).toBe('green');
    expect(ten?.available).toBe(1);
  });
});
