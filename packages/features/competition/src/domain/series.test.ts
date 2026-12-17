import { describe, expect, it } from 'vitest';
import { applyDraftAction, applyRoll, createMatchDraft, skipPlaySteps } from './match-draft.js';
import {
  resolveSeries,
  seriesMapsFromDraft,
  suggestMapWinner,
  withSuggestedWinners,
  type SeriesMap,
  type SeriesMapResult,
} from './series.js';

const maps = (regular: number): SeriesMap[] => [
  ...Array.from({ length: regular }, (_, index) => ({ index, tiebreaker: false })),
  { index: regular, tiebreaker: true },
];
const result = (index: number, winner: 'red' | 'blue'): SeriesMapResult => ({ index, winner });

describe('resolveSeries', () => {
  it('closes at first-to and the tiebreaker does not count for the match', () => {
    // best of 5 (first to 3): red wins 3 straight; later maps and the TB are informative only.
    const state = resolveSeries({
      maps: maps(4),
      results: [result(0, 'red'), result(1, 'red'), result(2, 'red'), result(3, 'blue'), result(4, 'blue')],
      firstTo: 3,
    });
    expect(state.winner).toBe('red');
    expect(state.status).toBe('finished');
    expect(state.score).toEqual({ red: 3, blue: 0 });
    const counts = state.maps.map((map) => map.countsForMatch);
    expect(counts).toEqual([true, true, true, false, false]);
    // The tiebreaker still reports its winner so its score can feed the stats.
    expect(state.maps[4]).toMatchObject({ tiebreaker: true, decided: true, winner: 'blue', countsForMatch: false });
  });

  it('plays the tiebreaker only when both teams are one map away', () => {
    const state = resolveSeries({
      maps: maps(4),
      results: [result(0, 'red'), result(1, 'blue'), result(2, 'red'), result(3, 'blue'), result(4, 'blue')],
      firstTo: 3,
    });
    expect(state.score).toEqual({ red: 2, blue: 3 });
    expect(state.winner).toBe('blue');
    expect(state.maps[4]?.countsForMatch).toBe(true);
  });

  it('stays pending while the tiebreaker (needed) has no result', () => {
    const state = resolveSeries({
      maps: maps(4),
      results: [result(0, 'red'), result(1, 'blue'), result(2, 'red'), result(3, 'blue')],
      firstTo: 3,
    });
    expect(state.status).toBe('pending');
    expect(state.winner).toBeUndefined();
    expect(state.maps[4]).toMatchObject({ decided: false, countsForMatch: true });
  });

  it('flags a tiebreaker as not needed as soon as a team clinches', () => {
    const state = resolveSeries({
      maps: maps(4),
      results: [result(0, 'red'), result(1, 'red'), result(2, 'red')],
      firstTo: 3,
    });
    expect(state.maps[4]?.countsForMatch).toBe(false);
  });

  it('a missing result leaves the later maps unknown', () => {
    const state = resolveSeries({ maps: maps(4), results: [result(0, 'red'), result(2, 'red')], firstTo: 3 });
    expect(state.score).toEqual({ red: 1, blue: 0 });
    expect(state.maps[2]?.countsForMatch).toBe(false);
  });
});

describe('suggestMapWinner', () => {
  it('suggests the higher score and leaves ties and missing scores to the referee', () => {
    expect(suggestMapWinner({ red: 900_000, blue: 800_000 })).toBe('red');
    expect(suggestMapWinner({ red: 1, blue: 2 })).toBe('blue');
    expect(suggestMapWinner({ red: 5, blue: 5 })).toBeUndefined();
    expect(suggestMapWinner({ red: 5 })).toBeUndefined();
  });

  it('never overrides a manual decision', () => {
    const results = withSuggestedWinners([
      { index: 0, scores: { red: 2, blue: 1 } },
      { index: 1, scores: { red: 1, blue: 9 }, winner: 'red', source: 'manual' },
    ]);
    expect(results[0]).toMatchObject({ winner: 'red', source: 'auto' });
    expect(results[1]).toMatchObject({ winner: 'red', source: 'manual' });
  });
});

describe('seriesMapsFromDraft', () => {
  it('lists the picks in order and ends with the tiebreaker', () => {
    let draft = createMatchDraft({ mode: 'manual', rules: { firstPick: 'red', bestOf: 3, firstTo: 2, protectsPerTeam: 0, bansPerTeam: 0 } });
    draft = applyDraftAction(draft, { type: 'pick', side: 'red', beatmap_id: 11, slot: 'NM1' });
    draft = skipPlaySteps(draft);
    draft = applyDraftAction(draft, { type: 'pick', side: 'blue', beatmap_id: 12, slot: 'HD1' });
    draft = skipPlaySteps(draft);
    const list = seriesMapsFromDraft(draft);
    expect(draft.status).toBe('playing');
    expect(list.map((map) => map.tiebreaker)).toEqual([false, false, true]);
    expect(list[0]).toMatchObject({ side: 'red', beatmap_id: 11, slot: 'NM1' });
    expect(list[1]).toMatchObject({ side: 'blue', beatmap_id: 12 });
  });

  it('works after a roll too', () => {
    const draft = applyRoll(createMatchDraft({ mode: 'manual', rules: { bestOf: 3, firstTo: 2 } }), 9, 1);
    expect(seriesMapsFromDraft(draft)).toHaveLength(3);
  });
});