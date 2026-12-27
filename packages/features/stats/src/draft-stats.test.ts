import { describe, expect, it } from 'vitest';
import { isForfeitMatch, isStatsRow, summarizeDraftActions } from './draft-stats.js';
import { summarizeTeamSlots } from './score-stats.js';

describe('stats eligibility', () => {
  it('drops forfeited matches only', () => {
    expect(isForfeitMatch({ status: 'forfeit' })).toBe(true);
    expect(isForfeitMatch({ status: 'finished', result: { forfeit: true } })).toBe(true);
    expect(isStatsRow({ match: { status: 'finished', result: {} } })).toBe(true);
  });

  it('keeps maps that did not count for the match', () => {
    const rows = [
      { match: { status: 'finished', result: {} }, details: { countsForMatch: true }, team_id: 1, slot: 'NM1', score: 900 },
      { match: { status: 'finished', result: {} }, details: { countsForMatch: false }, team_id: 1, slot: 'TB', score: 1200 },
      { match: { status: 'forfeit', result: {} }, details: {}, team_id: 1, slot: 'NM1', score: 5 },
    ].filter(isStatsRow);
    const [team] = summarizeTeamSlots(rows);
    expect(team?.slots.TB).toEqual({ best: 1200, average: 1200, plays: 1 });
    expect(team?.slots.NM1?.plays).toBe(1);
  });
});

describe('draft stats', () => {
  it('counts picks, bans and protects per slot and round with rates', () => {
    const stats = summarizeDraftActions([
      { round_id: 1, picks: [{ slot: 'NM1' }], bans: [{ slot: 'HD1' }], protects: [{ beatmap_id: 7 }] },
      { round_id: 1, picks: [{ slot: 'NM1' }, { slot: 'NM2' }], bans: [{ slot: 'HD1' }] },
      { round_id: 2, picks: [{ slot: 'NM1' }] },
      { round_id: 2 },
    ], new Map([['7', 'DT1']]));
    expect(stats.drafts).toBe(3);
    expect(stats.slots.find((slot) => slot.slot === 'NM1')).toMatchObject({ picks: 3, pick_rate: 100 });
    expect(stats.slots.find((slot) => slot.slot === 'HD1')).toMatchObject({ bans: 2, ban_rate: 66.7 });
    expect(stats.slots.find((slot) => slot.slot === 'DT1')).toMatchObject({ protects: 1, protect_rate: 33.3 });
    expect(stats.rounds.map((round) => [round.round_id, round.drafts])).toEqual([[1, 2], [2, 1]]);
  });
});