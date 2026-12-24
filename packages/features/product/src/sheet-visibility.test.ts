import { describe, expect, it } from 'vitest';
import {
  keepHiddenEntries, NOTHING_HIDDEN, sheetMappoolId, visibleSheetContent, visibleWorkspaceSettings,
} from './sheet-visibility.js';

const hidden = { rounds: new Set([2]), mappools: new Set([9]), beatmaps: new Set([20]) };

describe('sheet visibility', () => {
  it('leaves out rounds that are off and maps of unpublished pools', () => {
    const settings = {
      members: [1],
      rounds: [{ round_id: 1 }, { round_id: 2 }],
      roundBeatmaps: { 1: [10, 20], 2: [10] },
      roundBeatmapDetails: { 1: { 10: { slot: 'NM1' }, 20: { slot: 'HD1' } }, 2: { 10: {} } },
      prep: { 1: 'a', 2: 'b' },
    };
    expect(visibleWorkspaceSettings(settings, hidden)).toEqual({
      members: [1],
      rounds: [{ round_id: 1 }],
      roundBeatmaps: { 1: [10] },
      roundBeatmapDetails: { 1: { 10: { slot: 'NM1' } } },
      prep: { 1: 'a' },
    });
    expect(visibleWorkspaceSettings(settings, NOTHING_HIDDEN)).toEqual(settings);
  });

  it('leaves out what the team saved about hidden maps', () => {
    expect(visibleSheetContent({
      votes: [{ beatmap_id: 10 }, { beatmap_id: 20 }],
      comforts: { '5:10': 3, '5:20': 4 },
      meta: { beatmaps: [{ id: 20 }, { id: 10 }], notes: 'x' },
    }, hidden)).toEqual({
      votes: [{ beatmap_id: 10 }],
      comforts: { '5:10': 3 },
      meta: { beatmaps: [{ id: 10 }], notes: 'x' },
    });
  });

  it('keeps hidden entries when a whole list is saved', () => {
    const saved = [{ beatmap_id: 10, score: 1 }, { beatmap_id: 20, score: 2 }];
    expect(keepHiddenEntries('scores', saved, [{ beatmap_id: 10, score: 5 }], hidden))
      .toEqual([{ beatmap_id: 20, score: 2 }, { beatmap_id: 10, score: 5 }]);
    expect(keepHiddenEntries('meta', saved, { a: 1 }, hidden)).toEqual({ a: 1 });
  });

  it('knows the pool of a sheet by its meta or its name', () => {
    expect(sheetMappoolId({ name: 'default', content: { meta: { mappool_id: 9 } } })).toBe(9);
    expect(sheetMappoolId({ name: '12', content: {} })).toBe(12);
    expect(sheetMappoolId({ name: 'default', content: {} })).toBeNull();
  });
});
