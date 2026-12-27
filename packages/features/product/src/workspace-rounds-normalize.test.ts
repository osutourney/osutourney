import { describe, expect, it } from 'vitest';
import {
  isLegacyEmbeddedRound,
  needsWorkspaceRoundsNormalization,
  normalizeWorkspaceRounds,
} from './workspace-rounds-normalize.js';

describe('normalizeWorkspaceRounds', () => {
  it('detects legacy embedded rounds', () => {
    expect(isLegacyEmbeddedRound({ id: 1, name: 'Q', beatmaps: [{ id: 'a' }] })).toBe(true);
    expect(isLegacyEmbeddedRound({ round_id: 1, name: 'Q' })).toBe(false);
    expect(needsWorkspaceRoundsNormalization({
      rounds: [{ id: 1, name: 'Q', scores: [{ id: 's1' }] }],
    })).toBe(true);
  });

  it('splits embedded rounds into remake keys + sheet content', () => {
    const result = normalizeWorkspaceRounds({
      rounds: [{
        id: 1,
        name: 'Qualifiers',
        order: 0,
        beatmaps: [{
          id: 'bm1',
          beatmapId: 99,
          title: 'Song',
          artist: 'Artist',
          beatmapSlot: 'NM1',
        }],
        scores: [{ id: 's1', beatmapLocalId: 'bm1', user_id: 2, score: 100 }],
        votes: [{ beatmapLocalId: 'bm1', user_id: '2', preference: 'pick' }],
        marks: [],
        comforts: [{ beatmapLocalId: 'bm1', user_id: 2, value: 5 }],
        lineups: [{ beatmapLocalId: 'bm1', starterUserIds: [2] }],
        comments: [],
      }],
      member_user_ids: [2],
    });

    expect(result.changed).toBe(true);
    expect(result.settings.rounds).toEqual([
      { round_id: 1, name: 'Qualifiers', notes: '', order: 0 },
    ]);
    expect(result.settings.roundBeatmaps).toEqual({ 1: ['bm1'] });
    expect((result.settings.beatmapDetails as Record<string, unknown>).bm1).toMatchObject({
      title: 'Song',
      slot: 'NM1',
    });
    expect(result.sheetContent.scores).toHaveLength(1);
    expect(result.sheetContent.votes).toHaveLength(1);
    expect(result.sheetContent.comforts).toHaveLength(1);
  });

  it('is a no-op for already-normalized settings', () => {
    const settings = {
      rounds: [{ round_id: 1, name: 'Q', notes: '' }],
      roundBeatmaps: { 1: [10] },
    };
    const result = normalizeWorkspaceRounds(settings);
    expect(result.changed).toBe(false);
    expect(result.settings).toEqual(settings);
  });
});
