import { describe, expect, it } from 'vitest';
import {
  appendMetaListItem,
  patchSheetContent,
  upsertComfortEntry,
  upsertCommentEntry,
  upsertMarkEntry,
  upsertVoteEntry,
} from './team-sheet-fields.js';

describe('team sheet field upserts', () => {
  it('replaces votes by player and beatmap', () => {
    const first = upsertVoteEntry({}, {
      player_id: 'p1',
      beatmap_id: 'b1',
      vote: 'ban',
    });
    const second = upsertVoteEntry(first, {
      player_id: 'p1',
      beatmap_id: 'b1',
      vote: 'protect',
    });
    expect(second.votes).toEqual([{ player_id: 'p1', beatmap_id: 'b1', vote: 'protect' }]);
  });

  it('removes marks and comments when cleared', () => {
    const withMark = upsertMarkEntry({}, { beatmap_id: 'b1', mark: 'ban' });
    expect(upsertMarkEntry(withMark, { beatmap_id: 'b1', mark: null }).marks).toEqual([]);

    const withComment = upsertCommentEntry({}, {
      player_id: 'p1',
      beatmap_id: 'b1',
      comment: 'note',
    });
    expect(upsertCommentEntry(withComment, {
      player_id: 'p1',
      beatmap_id: 'b1',
      comment: '',
    }).comments).toEqual([]);
  });

  it('stores comforts as keyed list entries', () => {
    const content = upsertComfortEntry({}, {
      player_id: 'p1',
      beatmap_id: 'b1',
      comfort: 8,
    });
    expect(content.comforts).toEqual([{ player_id: 'p1', beatmap_id: 'b1', comfort: 8 }]);
  });

  it('patches top-level fields and nests unknown fields under meta', () => {
    expect(patchSheetContent({}, 'lineup', [{ beatmap_id: 'b1' }]).lineup)
      .toEqual([{ beatmap_id: 'b1' }]);
    expect(patchSheetContent({}, 'rounds', [{ name: 'QF' }]).meta).toEqual({
      rounds: [{ name: 'QF' }],
    });
  });

  it('stores scores at the top level, not under meta', () => {
    const rows = [{ player_id: 1, beatmap_id: 2, score: 123 }];
    const content = patchSheetContent({ meta: { title: 'QF' } }, 'scores', rows);
    expect(content.scores).toEqual(rows);
    expect(content.meta).toEqual({ title: 'QF' });
  });

  it('appends sheet meta rounds with generated ids', () => {
    const { content, item } = appendMetaListItem({}, 'rounds', { name: 'QF' });
    expect(item).toMatchObject({ name: 'QF' });
    expect(typeof item.id).toBe('string');
    expect(content.meta).toMatchObject({ rounds: [item] });
  });
});
