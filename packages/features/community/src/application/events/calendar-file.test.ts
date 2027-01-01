import { describe, expect, it } from 'vitest';
import type { FollowItem } from '../follows/follow-items.js';
import { buildIcs } from './calendar-file.js';

const item = (patch: Partial<FollowItem>): FollowItem => ({
  key: 'match:1', scheduledAt: new Date('2027-01-02T18:00:00Z'), endedAt: null, finished: false, cancelled: false,
  teamIds: [], matchup: 'A, B; C', editionId: 1, tournamentId: 1, tournamentSettings: {}, editionName: 'Cup', ...patch,
});

describe('buildIcs', () => {
  it('writes one escaped entry per dated item and skips hidden ones', () => {
    const file = buildIcs('Cup', [item({}), item({ key: 'match:2', hidden: true }), item({ key: 'match:3', scheduledAt: null })]);
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(file).toContain('DTSTART:20270102T180000Z');
    expect(file).toContain('DTEND:20270102T190000Z');
    expect(file).toContain('SUMMARY:A\\, B\\; C');
  });

  it('folds long lines', () => {
    const lines = buildIcs('Cup', [item({ matchup: 'x'.repeat(200) })]).split('\r\n');
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(75);
  });
});
