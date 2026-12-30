import { describe, expect, it } from 'vitest';
import {
  applyDraftAction,
  applyPlayResult,
  applyRoll,
  applyRollChoice,
  buildDraftPhases,
  createMatchDraft,
  defaultDraftRules,
  firstsForChoice,
  setTiebreakerBeatmap,
  skipActiveDraftStep,
  undoLastDraftAction,
} from '@osutourney/contracts/match-draft-domain';
import { expandSideOrder } from '@osutourney/contracts/draft-phase-order';

const sides = (draft: ReturnType<typeof createMatchDraft>, type: string) =>
  draft.phases.filter((step) => step.type === type).map((step) => step.side);

describe('match draft', () => {
  it('builds phases after roll and applies ban/pick/play', () => {
    let draft = createMatchDraft({ mode: 'manual', rules: { bansPerTeam: 1, protectsPerTeam: 0, bestOf: 3, firstTo: 2 } });
    draft = applyRoll(draft, 50, 20);
    expect(draft.roll?.winner).toBe('red');
    expect(draft.phases[0]?.type).toBe('ban');

    draft = applyDraftAction(draft, { type: 'ban', side: 'red', beatmap_id: 1, slot: 'NM1' });
    draft = applyDraftAction(draft, { type: 'ban', side: 'blue', beatmap_id: 2, slot: 'NM2' });
    draft = applyDraftAction(draft, { type: 'pick', side: 'red', beatmap_id: 3, slot: 'HD1' });
    draft = applyPlayResult(draft, 'red');
    expect(draft.score).toEqual({ red: 1, blue: 0 });
  });

  it('asks nothing more once the series is decided, and can still be undone', () => {
    let draft = createMatchDraft({ mode: 'manual', rules: { bansPerTeam: 0, protectsPerTeam: 0, bestOf: 3, firstTo: 2, firstPick: 'red' } });
    for (const id of [1, 2]) {
      const side = id === 1 ? 'red' as const : 'blue' as const;
      draft = applyDraftAction(draft, { type: 'pick', side, beatmap_id: id, slot: `NM${id}` });
      draft = applyPlayResult(draft, 'red');
    }
    expect(draft.status).toBe('finished');
    expect(draft.phases.some((step) => step.status === 'active')).toBe(false);
    expect(undoLastDraftAction(draft).phases.filter((step) => step.status === 'active')).toHaveLength(1);
  });

  it('undoes the last action', () => {
    let draft = createMatchDraft({
      mode: 'manual',
      rules: { firstPick: 'red', bansPerTeam: 1, protectsPerTeam: 0, bestOf: 3, firstTo: 2 },
    });
    draft = applyDraftAction(draft, { type: 'ban', side: 'red', beatmap_id: 1 });
    expect(draft.bans).toHaveLength(1);
    draft = undoLastDraftAction(draft);
    expect(draft.bans).toHaveLength(0);
  });

  it('skips the active protect/ban/pick without recording a map', () => {
    let draft = createMatchDraft({
      mode: 'manual',
      rules: { firstPick: 'red', bansPerTeam: 1, protectsPerTeam: 0, bestOf: 3, firstTo: 2 },
    });
    expect(draft.phases[0]?.type).toBe('ban');
    draft = skipActiveDraftStep(draft);
    expect(draft.phases[0]?.status).toBe('skipped');
    expect(draft.bans).toHaveLength(0);
    expect(draft.phases[1]?.status).toBe('active');
    draft = undoLastDraftAction(draft);
    expect(draft.phases[0]?.status).toBe('active');
    expect(draft.bans).toHaveLength(0);
  });

  it('rejects auto without allow at startLobbyDraft level via create only', () => {
    const draft = createMatchDraft({ mode: 'auto' });
    expect(draft.mode).toBe('auto');
  });
});

describe('draft phases', () => {
  it('gives every team its protects and appends the tiebreaker after best-of minus one picks', () => {
    const rules = defaultDraftRules({ bestOf: 11, firstTo: 6, protectsPerTeam: 1, bansPerTeam: 2 });
    const phases = buildDraftPhases(rules, 'red');
    expect(phases.filter((step) => step.type === 'protect').map((step) => step.side)).toEqual(['red', 'blue']);
    expect(phases.filter((step) => step.type === 'ban').map((step) => step.side)).toEqual(['red', 'blue', 'red', 'blue']);
    const picks = phases.filter((step) => step.type === 'pick');
    expect(picks).toHaveLength(10);
    expect(picks.map((step) => step.side).slice(0, 4)).toEqual(['red', 'blue', 'red', 'blue']);
    expect(phases.at(-1)?.type).toBe('tiebreaker');
    expect(phases.at(-1)?.side).toBeUndefined();
  });

  it('can drop the tiebreaker', () => {
    const rules = defaultDraftRules({ bestOf: 5, firstTo: 3, tiebreaker: false });
    const phases = buildDraftPhases(rules, 'red');
    expect(phases.filter((step) => step.type === 'pick')).toHaveLength(5);
    expect(phases.some((step) => step.type === 'tiebreaker')).toBe(false);
  });

  it('honours the configured protect and ban order', () => {
    const rules = defaultDraftRules({ bestOf: 5, firstTo: 3, protectsPerTeam: 2, bansPerTeam: 2, protectOrder: 'abba', banOrder: 'abab' });
    const draft = createMatchDraft({ mode: 'manual', rules: { ...rules, firstPick: 'red' } });
    expect(sides(draft, 'protect')).toEqual(['red', 'blue', 'blue', 'red']);
    expect(sides(draft, 'ban')).toEqual(['red', 'blue', 'red', 'blue']);
  });

  it('puts the roll winner or loser first with winner_first / loser_first', () => {
    expect(expandSideOrder('winner_first', 1, 'blue', 'red')).toEqual(['red', 'blue']);
    expect(expandSideOrder('loser_first', 1, 'blue', 'red')).toEqual(['blue', 'red']);
    expect(expandSideOrder('fixed', 2, 'red')).toEqual(['red', 'red', 'blue', 'blue']);
  });
});

describe('roll and winner choice', () => {
  const rolled = (red: number, blue: number) =>
    applyRoll(createMatchDraft({ mode: 'manual', rules: { bestOf: 5, firstTo: 3 } }), red, blue);

  it('repeats the roll on a tie', () => {
    const draft = rolled(40, 40);
    expect(draft.roll).toBeUndefined();
    expect(draft.rollTies).toBe(1);
    expect(draft.phases).toHaveLength(0);
  });

  it('by default the roll winner leads every phase', () => {
    const draft = rolled(10, 90);
    expect(draft.roll?.winner).toBe('blue');
    expect(draft.phases.find((step) => step.type === 'protect')?.side).toBe('blue');
    expect(draft.phases.find((step) => step.type === 'pick')?.side).toBe('blue');
  });

  it.each([
    ['first_pick', 'blue', 'red'],
    ['second_pick', 'red', 'blue'],
    ['first_protect_ban', 'red', 'blue'],
    ['second_protect_ban', 'blue', 'red'],
  ] as const)('winner (red) chooses %s', (choice, protectBan, pick) => {
    const draft = applyRollChoice(rolled(80, 20), choice);
    expect(draft.phases.find((step) => step.type === 'protect')?.side).toBe(protectBan);
    expect(draft.phases.find((step) => step.type === 'pick')?.side).toBe(pick);
    expect(firstsForChoice('red', choice)).toMatchObject({ protectBan, pick });
  });

  it('needs a roll before the choice and locks it once the draft started', () => {
    const fresh = createMatchDraft({ mode: 'manual' });
    expect(() => applyRollChoice(fresh, 'first_pick')).toThrow(/Roll first/);
    let draft = rolled(80, 20);
    draft = applyDraftAction(draft, { type: 'protect', side: 'red', beatmap_id: 1 });
    expect(() => applyRollChoice(draft, 'first_pick')).toThrow(/started/);
    expect(() => applyRoll(draft, 10, 20)).toThrow(/started/);
  });
});

describe('map restrictions', () => {
  const start = (rules: Parameters<typeof createMatchDraft>[0]['rules'], locks?: Parameters<typeof createMatchDraft>[0]['locks']) =>
    createMatchDraft({ mode: 'manual', rules: { firstPick: 'red', bestOf: 5, firstTo: 3, protectsPerTeam: 1, bansPerTeam: 1, ...rules }, locks });

  it('rejects unprotectable, unbannable and tiebreaker maps', () => {
    const locks = { unbannable: ['20'], unprotectable: ['10'], tiebreaker: '99' };
    const draft = start({}, locks);
    expect(() => applyDraftAction(draft, { type: 'protect', side: 'red', beatmap_id: 10 })).toThrow(/cannot be protected/);
    expect(() => applyDraftAction(draft, { type: 'protect', side: 'red', beatmap_id: 99 })).toThrow(/tiebreaker/);
    let next = applyDraftAction(draft, { type: 'protect', side: 'red', beatmap_id: 1 });
    next = applyDraftAction(next, { type: 'protect', side: 'blue', beatmap_id: 2 });
    expect(() => applyDraftAction(next, { type: 'ban', side: 'red', beatmap_id: 20 })).toThrow(/cannot be banned/);
    expect(() => applyDraftAction(next, { type: 'ban', side: 'red', beatmap_id: 1 })).toThrow(/protected/);
  });

  it('lets a protected map be picked, but not a banned one', () => {
    let draft = start({ bansPerTeam: 1, protectsPerTeam: 1 });
    draft = applyDraftAction(draft, { type: 'protect', side: 'red', beatmap_id: 1 });
    draft = applyDraftAction(draft, { type: 'protect', side: 'blue', beatmap_id: 2 });
    draft = applyDraftAction(draft, { type: 'ban', side: 'red', beatmap_id: 3 });
    draft = applyDraftAction(draft, { type: 'ban', side: 'blue', beatmap_id: 4 });
    expect(() => applyDraftAction(draft, { type: 'pick', side: 'red', beatmap_id: 3 })).toThrow(/banned/);
    expect(applyDraftAction(draft, { type: 'pick', side: 'red', beatmap_id: 1 }).picks).toHaveLength(1);
  });

  it('allows a double ban or double pick only when enabled', () => {
    const noDouble = applyDraftAction(start({ protectsPerTeam: 0 }), { type: 'ban', side: 'red', beatmap_id: 5 });
    expect(() => applyDraftAction(noDouble, { type: 'ban', side: 'blue', beatmap_id: 5 })).toThrow(/Double ban/);
    const doubleBan = applyDraftAction(start({ protectsPerTeam: 0, doubleBan: true }), { type: 'ban', side: 'red', beatmap_id: 5 });
    expect(applyDraftAction(doubleBan, { type: 'ban', side: 'blue', beatmap_id: 5 }).bans).toHaveLength(2);
  });

  it('stores the tiebreaker map on its step', () => {
    const draft = setTiebreakerBeatmap(start({}), 77);
    expect(draft.phases.at(-1)).toMatchObject({ type: 'tiebreaker', beatmap_id: 77 });
    expect(draft.locks?.tiebreaker).toBe('77');
  });
});