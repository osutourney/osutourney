import { describe, expect, it } from 'vitest';
import {
  matchReadiness, mergeMatchMeta, patchMatchMetaSchema, readMatchMeta, resolveMatchTimers,
} from './match-meta.js';

const NOW = new Date('2026-12-05T12:00:00Z');
const codes = (input: Parameters<typeof matchReadiness>[0]) => matchReadiness(input).map((n) => n.code);

describe('match meta', () => {
  it('reads only valid http(s) links and trims the label', () => {
    expect(readMatchMeta({
      streamUrl: 'https://twitch.tv/x', vodUrl: 'javascript:alert(1)', eventLabel: ' Showmatch ', hidden: true,
    })).toEqual({ streamUrl: 'https://twitch.tv/x', streamUrls: ['https://twitch.tv/x'], vodUrl: undefined, eventLabel: 'Showmatch', hidden: true });
  });

  it('rejects non-http links in patches', () => {
    expect(patchMatchMetaSchema.safeParse({ vodUrl: 'ftp://x' }).success).toBe(false);
    expect(patchMatchMetaSchema.safeParse({ vodUrl: '' }).success).toBe(true);
  });

  it('merges a patch, keeps unrelated result keys and clears emptied fields', () => {
    const merged = mergeMatchMeta(
      { home_score: 3, vodUrl: 'https://a.test/v', eventLabel: 'Old' },
      { vodUrl: '', eventLabel: 'Losers final', streamUrl: 'https://twitch.tv/y', hidden: true },
    );
    expect(merged).toEqual({
      home_score: 3, eventLabel: 'Losers final', streamUrl: 'https://twitch.tv/y', hidden: true,
    });
    expect(mergeMatchMeta(merged, { hidden: false })).not.toHaveProperty('hidden');
  });
});

describe('match links', () => {
  it('shows the latest stream and the first recording', () => {
    const merged = mergeMatchMeta({}, {
      streamUrls: ['https://a.test/1', 'https://a.test/2'], vodUrls: ['https://v.test/1', 'https://v.test/2'],
    });
    expect(merged).toMatchObject({ streamUrl: 'https://a.test/2', vodUrl: 'https://v.test/1' });
    expect(readMatchMeta(merged).streamUrls).toHaveLength(2);
    expect(mergeMatchMeta(merged, { streamUrls: [] })).not.toHaveProperty('streamUrl');
  });

  it('reads a match saved with one link as a list of one', () => {
    expect(readMatchMeta({ streamUrl: 'https://a.test/1' }).streamUrls).toEqual(['https://a.test/1']);
  });
});

describe('matchReadiness', () => {
  const base = { now: NOW, status: 'scheduled', homeTeamId: 1, awayTeamId: 2, refereeIds: [9] };

  it('counts down to a scheduled match with everything set', () => {
    expect(matchReadiness({ ...base, scheduledAt: '2026-12-05T13:30:00Z' }))
      .toEqual([{ code: 'starts_in', severity: 'info', minutes: 90 }]);
  });

  it('warns about missing teams, referee and schedule', () => {
    expect(codes({ ...base, homeTeamId: null, refereeIds: [] })).toEqual([
      'missing_teams', 'missing_referee', 'missing_schedule',
    ]);
  });

  it('flags a match that should have started', () => {
    expect(matchReadiness({ ...base, scheduledAt: '2026-12-05T11:00:00Z' }).at(-1))
      .toEqual({ code: 'overdue', severity: 'warning', minutes: 60 });
  });

  it('asks for the mp link while ongoing and for mp link + VOD once finished', () => {
    expect(codes({ ...base, status: 'in_progress' })).toEqual(['ongoing', 'missing_mp_link']);
    expect(codes({ ...base, status: 'completed' })).toEqual(['finished', 'missing_mp_link', 'missing_vod']);
    expect(codes({ ...base, status: 'completed', mpLink: '123', vodUrl: 'https://a.test/v', hidden: true }))
      .toEqual(['hidden', 'finished']);
  });
});

describe('match deadline timers', () => {
  const base = { now: NOW, status: 'scheduled', homeTeamId: 1, awayTeamId: 2, refereeIds: [9] };
  const timers = { lineupLockSec: 900, lateBanSec: 600, autoForfeitSec: 1200 };

  it('locks the lineup shortly before the start', () => {
    expect(codes({ ...base, scheduledAt: '2026-12-05T12:10:00Z', timers })).toEqual(['starts_in', 'lineup_locked']);
    expect(codes({ ...base, scheduledAt: '2026-12-05T12:30:00Z', timers })).toEqual(['starts_in']);
  });

  it('loses bans and allows a forfeit once the thresholds pass', () => {
    expect(codes({ ...base, scheduledAt: '2026-12-05T11:48:00Z', timers }))
      .toEqual(['overdue', 'lineup_locked', 'late_ban']);
    expect(codes({ ...base, scheduledAt: '2026-12-05T11:30:00Z', timers }))
      .toEqual(['overdue', 'lineup_locked', 'late_ban', 'forfeit_due']);
  });

  it('lets round timers override edition timers and ignores invalid values', () => {
    expect(resolveMatchTimers({ lateBanSec: 300, lineupLockSec: 60 }, { lateBanSec: 900, autoForfeitSec: 'x' }))
      .toEqual({ lineupLockSec: 60, lateBanSec: 900, autoForfeitSec: undefined });
  });
});