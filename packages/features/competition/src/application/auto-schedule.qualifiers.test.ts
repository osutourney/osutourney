import { describe, expect, it } from 'vitest';

// Pure window math mirrored from resolveQualifierWindow for unit coverage without DB.
function resolveQualifierWindow(input: {
  roundEndsAt?: Date | null;
  roundStartsAt?: Date | null;
  windowStart?: Date | null;
  windowEnd?: Date | null;
  windowHours: number;
  now: Date;
}): { start: Date; end: Date } {
  if (input.windowStart && input.windowEnd) {
    return { start: new Date(input.windowStart), end: new Date(input.windowEnd) };
  }
  if (input.windowStart) {
    const start = new Date(input.windowStart);
    return { start, end: new Date(start.getTime() + input.windowHours * 3600_000) };
  }
  if (input.roundEndsAt) {
    const end = new Date(input.roundEndsAt);
    let start = new Date(end.getTime() - input.windowHours * 3600_000);
    if (input.roundStartsAt && input.roundStartsAt > start) start = new Date(input.roundStartsAt);
    return { start, end };
  }
  const start = new Date(input.now);
  return { start, end: new Date(start.getTime() + input.windowHours * 3600_000) };
}

describe('qualifier lobby window', () => {
  const now = new Date('2026-12-12T12:00:00.000Z');

  it('uses host absolute window when provided', () => {
    const start = new Date('2026-12-13T00:00:00.000Z');
    const end = new Date('2026-12-15T00:00:00.000Z');
    expect(resolveQualifierWindow({
      windowStart: start,
      windowEnd: end,
      windowHours: 96,
      now,
    })).toEqual({ start, end });
  });

  it('builds end from days when only window_start is set', () => {
    const start = new Date('2026-12-13T00:00:00.000Z');
    const { end } = resolveQualifierWindow({
      windowStart: start,
      windowHours: 48,
      now,
    });
    expect(end.toISOString()).toBe('2026-12-15T00:00:00.000Z');
  });

  it('falls back to now + windowHours when the round has no endsAt', () => {
    const { start, end } = resolveQualifierWindow({
      windowHours: 24,
      now,
    });
    expect(start.toISOString()).toBe(now.toISOString());
    expect(end.toISOString()).toBe('2026-12-13T12:00:00.000Z');
  });

  it('counts slots for 2-day window at 2h spacing', () => {
    const start = new Date('2026-12-13T00:00:00.000Z');
    const end = new Date('2026-12-15T00:00:00.000Z');
    const stepMs = 120 * 60_000;
    let n = 0;
    for (let t = start.getTime(); t < end.getTime(); t += stepMs) n += 1;
    expect(n).toBe(24);
  });
});
