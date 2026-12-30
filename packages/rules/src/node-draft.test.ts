import { describe, expect, it } from 'vitest';
import {
  forcedRollChoice,
  needsRollChoice,
  usedBeatmapIdsForDraftStep,
  type NodeDraft,
} from './node-draft.js';

function draft(partial: Partial<NodeDraft> & Pick<NodeDraft, 'rules'>): NodeDraft {
  return {
    phases: [],
    protects: [],
    bans: [],
    picks: [],
    score: { red: 0, blue: 0 },
    status: 'drafting',
    ...partial,
  };
}

describe('usedBeatmapIdsForDraftStep', () => {
  const base = draft({
    rules: { doublePick: false, doubleBan: false },
    protects: [{ side: 'red', beatmap_id: 1, slot: 'NM1' }],
    bans: [{ side: 'blue', beatmap_id: 2, slot: 'HD1' }],
    picks: [{ side: 'red', beatmap_id: 3, slot: 'HR1' }],
  });

  it('blocks any used map on protect', () => {
    expect(usedBeatmapIdsForDraftStep(base, 'protect').sort()).toEqual([1, 2, 3]);
  });

  it('keeps protects pickable and bans blocked on pick', () => {
    expect(usedBeatmapIdsForDraftStep(base, 'pick').sort()).toEqual([2, 3]);
  });

  it('allows re-picking the same map when doublePick is on', () => {
    const withDouble = draft({
      ...base,
      rules: { doublePick: true, doubleBan: false },
    });
    expect(usedBeatmapIdsForDraftStep(withDouble, 'pick')).toEqual([2]);
  });

  it('allows re-banning the same map when doubleBan is on', () => {
    const withDouble = draft({
      ...base,
      rules: { doublePick: false, doubleBan: true },
    });
    expect(usedBeatmapIdsForDraftStep(withDouble, 'ban').sort()).toEqual([1, 3]);
  });
});

describe('roll choice helpers', () => {
  it('maps forced rollOutcome values', () => {
    expect(forcedRollChoice('winner_first_pick')).toBe('first_pick');
    expect(forcedRollChoice('winner_first_ban')).toBe('first_protect_ban');
    expect(forcedRollChoice('winner_first_protect_ban')).toBe('first_protect_ban');
    expect(forcedRollChoice('winner_chooses')).toBeNull();
  });

  it('needs a manual choice only for winner_chooses before progress', () => {
    const rolled = draft({
      rules: {},
      roll: { red: 100, blue: 0, winner: 'red' },
      phases: [{ index: 0, type: 'ban', side: 'red', status: 'active' }],
    });
    expect(needsRollChoice(rolled, 'winner_chooses')).toBe(true);
    expect(needsRollChoice({ ...rolled, choice: 'first_pick' }, 'winner_chooses')).toBe(false);
    expect(needsRollChoice(rolled, 'winner_first_pick')).toBe(false);
  });
});
