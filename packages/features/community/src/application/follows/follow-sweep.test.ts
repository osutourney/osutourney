import { describe, expect, it } from 'vitest';
import type { FollowItem } from './follow-items.js';
import { nextNotice } from './follow-sweep.js';

const now = new Date('2027-01-01T12:00:00Z');
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const item = (patch: Partial<FollowItem>): FollowItem => ({
  key: 'match:1', scheduledAt: null, endedAt: null, finished: false, cancelled: false,
  teamIds: [1, 2], matchup: 'A vs B', editionId: 1, tournamentId: 1, tournamentSettings: {}, editionName: 'Cup',
  ...patch,
});
const known = (patch = {}) => ({ scheduledAt: null, remindedFor: null, resultSent: false, ...patch });

describe('follow notices', () => {
  it('tells a new date once, and again only when it changes', () => {
    const first = nextNotice(item({ scheduledAt: at(120) }), undefined, true, now);
    expect(first.event).toBe('scheduled');
    expect(nextNotice(item({ scheduledAt: at(120) }), first.known, true, now).event).toBeUndefined();
    expect(nextNotice(item({ scheduledAt: at(180) }), first.known, true, now).event).toBe('rescheduled');
    expect(nextNotice(item({}), first.known, true, now).event).toBe('unscheduled');
    expect(nextNotice(item({ cancelled: true }), first.known, false, now).event).toBe('cancelled');
  });

  it('reminds once within fifteen minutes, again after a move', () => {
    const due = nextNotice(item({ scheduledAt: at(10) }), known({ scheduledAt: at(10) }), false, now);
    expect(due.event).toBe('reminder');
    expect(nextNotice(item({ scheduledAt: at(10) }), due.known, false, now).event).toBeUndefined();
    expect(nextNotice(item({ scheduledAt: at(14) }), due.known, false, now).event).toBe('reminder');
    expect(nextNotice(item({ scheduledAt: at(-5) }), undefined, false, now).event).toBeUndefined();
  });

  it('gives results to team followers only, and never old ones', () => {
    const over = item({ finished: true, endedAt: at(-10) });
    expect(nextNotice(over, known(), true, now).event).toBe('result');
    expect(nextNotice(over, known(), false, now).event).toBeUndefined();
    expect(nextNotice(over, known({ resultSent: true }), true, now).event).toBeUndefined();
    expect(nextNotice(item({ finished: true, endedAt: at(-3000) }), undefined, true, now).event).toBeUndefined();
  });
});

describe('event notices', () => {
  const event = (patch: Partial<FollowItem>) => item({ key: 'event:1', isEvent: true, teamIds: [], ...patch });

  it('reminds, then tells the start once', () => {
    const due = nextNotice(event({ scheduledAt: at(10) }), known({ scheduledAt: at(10) }), false, now);
    expect(due.event).toBe('reminder');
    const started = nextNotice(event({ scheduledAt: at(-1) }), known({ scheduledAt: at(-1) }), false, now);
    expect(started.event).toBe('started');
    expect(nextNotice(event({ scheduledAt: at(-1) }), started.known, false, now).event).toBeUndefined();
  });

  it('tells moves and cancellations, and nothing of one found already over', () => {
    const set = nextNotice(event({ scheduledAt: at(120) }), undefined, false, now);
    expect(set.event).toBe('scheduled');
    expect(nextNotice(event({ scheduledAt: at(180) }), set.known, false, now).event).toBe('rescheduled');
    expect(nextNotice(event({ scheduledAt: at(120), cancelled: true }), set.known, false, now).event).toBe('cancelled');
    expect(nextNotice(event({ scheduledAt: at(-5) }), undefined, false, now).event).toBeUndefined();
  });
});
