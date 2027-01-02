import type { SecondBan } from '@osutourney/contracts/competition';
import { describe, expect, it } from 'vitest';
import { draftLog } from './draft-log.js';
import {
  applyDraftAction,
  applyDraftEdit,
  applyPlayResult,
  applyRoll,
  createMatchDraft,
  overrideDraftScore,
  undoLastDraftAction,
  type DraftRules,
  type MatchDraft,
} from './match-draft-domain.js';
import { readNodeDraft, type DraftSide } from './node-draft.js';

const rules: Partial<DraftRules> = { protectsPerTeam: 0, bansPerTeam: 0, bestOf: 5, firstTo: 3 };

const start = (extra: Partial<DraftRules> = {}) =>
  applyRoll(createMatchDraft({ mode: 'manual', rules: { ...rules, ...extra } }), 90, 10);

const active = (draft: MatchDraft) => draft.phases.find((step) => step.status === 'active')!;

function map(draft: MatchDraft, beatmap_id: number, slot = `NM${beatmap_id}`, side?: DraftSide) {
  const step = active(draft);
  return applyDraftAction(draft, {
    type: step.type as 'ban' | 'pick', side: side ?? step.side!, beatmap_id, slot,
  });
}

const played = (draft: MatchDraft, beatmap_id: number, winner: DraftSide) =>
  applyPlayResult(map(draft, beatmap_id), winner);

describe('score from the map winners', () => {
  it('counts a map once after win, undo, win', () => {
    const first = played(start(), 1, 'red');
    const undone = undoLastDraftAction(first);
    expect(undone.score).toEqual({ red: 0, blue: 0 });
    expect(applyPlayResult(undone, 'red').score).toEqual({ red: 1, blue: 0 });
  });

  it('adds to a score typed by staff, and keeps it through undo', () => {
    const typed = overrideDraftScore(start(), { red: 1, blue: 1 });
    const won = played(typed, 1, 'red');
    expect(won.score).toEqual({ red: 2, blue: 1 });
    expect(undoLastDraftAction(won).score).toEqual({ red: 1, blue: 1 });
  });

  it('repairs a draft saved with a point counted twice and no winner', () => {
    const won = played(start(), 1, 'red');
    const legacy = {
      ...won,
      score: { red: 2, blue: 0 },
      phases: won.phases.map((step) => (step.type === 'play' ? { ...step, side: undefined } : step)),
    };
    expect(readNodeDraft({ draft: legacy })!.score).toEqual({ red: 1, blue: 0 });
    const fixed = applyDraftEdit(legacy, { type: 'pick', index: 0, winner: 'red' });
    expect(fixed.score).toEqual({ red: 1, blue: 0 });
    expect(undoLastDraftAction(legacy).score).toEqual({ red: 0, blue: 0 });
  });

  it('recomputes the score and reopens the series when a winner is corrected', () => {
    let draft = start({ bestOf: 3, firstTo: 2, tiebreaker: false });
    draft = played(draft, 1, 'red');
    draft = played(draft, 2, 'red');
    expect(draft.status).toBe('finished');
    const fixed = applyDraftEdit(draft, { type: 'pick', index: 1, winner: 'blue' });
    expect(fixed.score).toEqual({ red: 1, blue: 1 });
    expect(fixed.status).toBe('playing');
    expect(active(fixed).type).toBe('pick');
    expect(applyDraftEdit(fixed, { type: 'pick', index: 1, winner: 'red' }).status).toBe('finished');
  });
});

describe('editing a done entry', () => {
  it('changes its map and keeps the later steps', () => {
    let draft = start({ bansPerTeam: 1 });
    draft = map(map(draft, 1), 2);
    const edited = applyDraftEdit(draft, { type: 'ban', index: 0, beatmap_id: 3, slot: 'HD1' });
    expect(edited.bans.map((row) => row.beatmap_id)).toEqual([3, 2]);
    expect(edited.phases).toEqual(draft.phases);
  });

  it('applies the rules of the live draft', () => {
    let draft = start({ bansPerTeam: 1, maxSameModBanStreak: 1 });
    draft = map(map(draft, 1, 'NM1'), 2, 'HD1');
    expect(() => applyDraftEdit(draft, { type: 'ban', index: 0, beatmap_id: 2, slot: 'HD1' })).toThrow('Double ban');
    expect(() => applyDraftEdit(draft, { type: 'ban', index: 0, beatmap_id: 3, slot: 'HD2' })).toThrow('Same-mod');
  });
});

describe('second ban phase', () => {
  const second = (first: SecondBan['first']) =>
    start({ tiebreaker: false, secondBan: { afterPicks: 1, bansPerTeam: 1, first } });
  const sides = (draft: MatchDraft) => draft.phases.filter((step) => step.secondBan).map((step) => step.side);

  it('is absent without the setting, and when no pick would follow', () => {
    expect(sides(start())).toEqual([]);
    const late = start({ tiebreaker: false, secondBan: { afterPicks: 5, bansPerTeam: 1, first: 'same' } });
    expect(sides(late)).toEqual([]);
  });

  it('comes after the map is played and leaves the pick alternation alone', () => {
    let draft = played(second('same'), 1, 'blue');
    expect(active(draft)).toMatchObject({ type: 'ban', side: 'red', secondBan: true });
    draft = map(map(draft, 2), 3);
    expect(active(draft)).toMatchObject({ type: 'pick', side: 'blue' });
  });

  it('follows the map result, and again after undo or correction', () => {
    const draft = second('last_map_loser');
    expect(sides(draft)).toEqual([undefined, undefined]);
    const won = played(draft, 1, 'red');
    expect(sides(won)).toEqual(['blue', 'red']);
    expect(sides(undoLastDraftAction(won))).toEqual([undefined, undefined]);
    expect(sides(applyDraftEdit(won, { type: 'pick', index: 0, winner: 'blue' }))).toEqual(['red', 'blue']);
  });

  it('takes the side of the first ban when no winner is known, and forgets it on undo', () => {
    const picked = map(second('last_map_winner'), 1);
    const unknown = {
      ...picked,
      phases: picked.phases.map((step) => {
        if (step.type !== 'play' || step.status !== 'active') return step;
        return { ...step, status: 'done' as const };
      }).map((step, i, all) => (step.secondBan && !all[i - 1]?.secondBan ? { ...step, status: 'active' as const } : step)),
    };
    const banned = map(unknown, 2, 'NM2', 'blue');
    expect(sides(banned)).toEqual(['blue', 'red']);
    expect(sides(undoLastDraftAction(banned))).toEqual([undefined, undefined]);
  });

  it('is its own section of the log', () => {
    const log = draftLog(played(second('last_map_winner'), 1, 'red'));
    expect(log.sections.map((section) => [section.type, section.secondBan])).toEqual([
      ['pick', false], ['ban', true], ['pick', false],
    ]);
    expect(log.now).toMatchObject({ kind: 'map', action: 'ban', side: 'red', secondBan: true });
    expect(log.sections[0]!.rows[0]).toMatchObject({ winner: 'red', played: true, index: 0 });
  });
});
