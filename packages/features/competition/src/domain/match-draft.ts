import { expandSideOrder, otherSide, type DraftPhaseOrder } from './draft-order.js';

export type DraftMode = 'manual' | 'auto';
export type DraftSide = 'red' | 'blue';
export type DraftStepType = 'ban' | 'protect' | 'pick' | 'play' | 'tiebreaker';
export type DraftStepStatus = 'pending' | 'active' | 'done' | 'skipped';
export type FirstPickPolicy = 'roll' | 'red' | 'blue';

/** What the roll winner picks: who goes first on the pick order or on protects/bans. */
export type RollChoice = 'first_pick' | 'second_pick' | 'first_protect_ban' | 'second_protect_ban';

export type LineupMode = 'strict' | 'flexible';

export type DraftRules = {
  bansPerTeam: number;
  protectsPerTeam: number;
  firstPick: FirstPickPolicy;
  bestOf: number;
  firstTo: number;
  /** Order of the protect actions (default alternating). */
  protectOrder?: DraftPhaseOrder;
  /** Order of the ban actions (default ABBA). */
  banOrder?: DraftPhaseOrder;
  /** The same map may be picked more than once in a match (legacy). */
  doublePick?: boolean;
  /** Both teams may ban the same map (legacy). */
  doubleBan?: boolean;
  /** Max consecutive picks of the same mod family (`NM1`→`NM2`). */
  maxSameModPickStreak?: number;
  /** Max consecutive bans of the same mod family. */
  maxSameModBanStreak?: number;
  /** Append the tiebreaker as last map (default true). */
  tiebreaker?: boolean;
  /** Players expected per side in the MP (e.g. 3 for 3v3). */
  playersPerSide?: number;
  /** strict = wait for full cupo; flexible = short-handed needs !continue. */
  lineupMode?: LineupMode;
};

export type DraftStep = {
  index: number;
  type: DraftStepType;
  side?: DraftSide;
  slot?: string;
  beatmap_id?: number;
  status: DraftStepStatus;
};

export type DraftEntry = {
  side: DraftSide;
  slot?: string;
  beatmap_id?: number;
  at: string;
};

/** Maps the pool forbids to ban/protect, and the tiebreaker map (ids compared as strings). */
export type DraftLocks = {
  unbannable: string[];
  unprotectable: string[];
  tiebreaker?: string;
};

export type MatchDraft = {
  mode: DraftMode;
  mappool_id?: number;
  rules: DraftRules;
  locks?: DraftLocks;
  phases: DraftStep[];
  currentStep: number;
  roll?: { red: number; blue: number; winner: DraftSide };
  /** Rolls that tied and must be repeated. */
  rollTies?: number;
  /** What the roll winner chose (absent = the winner leads every phase). */
  choice?: RollChoice;
  protects: DraftEntry[];
  bans: DraftEntry[];
  picks: DraftEntry[];
  score: { red: number; blue: number };
  mpIds: string[];
  status: 'idle' | 'drafting' | 'playing' | 'finished';
};

/** Who leads each part of the draft. `winner` is only needed by winner_first/loser_first orders. */
export type DraftFirsts = { protectBan: DraftSide; pick: DraftSide; winner?: DraftSide };

export const defaultDraftRules = (partial?: Partial<DraftRules>): DraftRules => ({
  bansPerTeam: partial?.bansPerTeam ?? 2,
  protectsPerTeam: partial?.protectsPerTeam ?? 1,
  firstPick: partial?.firstPick ?? 'roll',
  bestOf: partial?.bestOf ?? 5,
  firstTo: partial?.firstTo ?? 3,
  protectOrder: partial?.protectOrder,
  banOrder: partial?.banOrder,
  doublePick: partial?.doublePick,
  doubleBan: partial?.doubleBan,
  maxSameModPickStreak: partial?.maxSameModPickStreak,
  maxSameModBanStreak: partial?.maxSameModBanStreak,
  tiebreaker: partial?.tiebreaker,
  playersPerSide: partial?.playersPerSide,
  lineupMode: partial?.lineupMode,
});

function modFamily(slot: string): string {
  const trimmed = slot.trim();
  if (!trimmed) return '';
  return trimmed.replace(/[0-9]+$/i, '').toUpperCase() || trimmed.toUpperCase();
}

function wouldExceedSameModStreak(
  entries: DraftEntry[],
  nextSlot: string | undefined,
  max: number | undefined,
): boolean {
  if (!nextSlot || max == null || max <= 0) return false;
  const family = modFamily(nextSlot);
  if (!family) return false;
  let streak = 0;
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const slot = entries[i]?.slot;
    if (!slot || modFamily(slot) !== family) break;
    streak += 1;
  }
  return streak + 1 > max;
}

/** Translates the roll winner's choice into who leads protects/bans and who leads the picks. */
export function firstsForChoice(winner: DraftSide, choice?: RollChoice): DraftFirsts {
  const loser = otherSide(winner);
  if (choice === 'first_pick') return { protectBan: loser, pick: winner, winner };
  if (choice === 'second_pick') return { protectBan: winner, pick: loser, winner };
  if (choice === 'first_protect_ban') return { protectBan: winner, pick: loser, winner };
  if (choice === 'second_protect_ban') return { protectBan: loser, pick: winner, winner };
  return { protectBan: winner, pick: winner, winner };
}

/** Maps in a match including the tiebreaker (best of 11 = 10 picks + tiebreaker). */
export function totalMaps(rules: DraftRules): number {
  return Math.max(rules.bestOf, rules.firstTo * 2 - 1);
}

/** Protect -> ban -> pick/play phases; the tiebreaker closes the list as its own play step. */
export function buildDraftPhases(
  rules: DraftRules,
  first: DraftSide | DraftFirsts = 'red',
  locks?: DraftLocks,
): DraftStep[] {
  const firsts: DraftFirsts = typeof first === 'string'
    ? { protectBan: first, pick: first, winner: first }
    : first;
  const phases: DraftStep[] = [];
  const push = (type: DraftStepType, side?: DraftSide, beatmap_id?: number) => {
    phases.push({
      index: phases.length, type, side, beatmap_id, status: phases.length === 0 ? 'active' : 'pending',
    });
  };

  const protectSides = expandSideOrder(
    rules.protectOrder ?? 'abab', rules.protectsPerTeam, firsts.protectBan, firsts.winner,
  );
  for (const side of protectSides) push('protect', side);

  const banSides = expandSideOrder(
    rules.banOrder ?? 'abba', rules.bansPerTeam, firsts.protectBan, firsts.winner,
  );
  for (const side of banSides) push('ban', side);

  const withTiebreaker = rules.tiebreaker !== false;
  const picks = Math.max(0, totalMaps(rules) - (withTiebreaker ? 1 : 0));
  for (let i = 0; i < picks; i++) {
    push('pick', i % 2 === 0 ? firsts.pick : otherSide(firsts.pick));
    push('play');
  }
  if (withTiebreaker) {
    const tb = locks?.tiebreaker === undefined ? undefined : Number(locks.tiebreaker);
    push('tiebreaker', undefined, tb !== undefined && Number.isFinite(tb) ? tb : undefined);
  }
  return phases;
}

export function createMatchDraft(input: {
  mode: DraftMode;
  mappool_id?: number;
  rules?: Partial<DraftRules>;
  locks?: DraftLocks;
}): MatchDraft {
  const rules = defaultDraftRules(input.rules);
  const firstSide: DraftSide = rules.firstPick === 'blue' ? 'blue' : 'red';
  const phases = rules.firstPick === 'roll'
    ? []
    : buildDraftPhases(rules, firstSide, input.locks);
  return {
    mode: input.mode,
    mappool_id: input.mappool_id,
    rules,
    locks: input.locks,
    phases,
    currentStep: 0,
    protects: [],
    bans: [],
    picks: [],
    score: { red: 0, blue: 0 },
    mpIds: [],
    status: 'drafting',
  };
}

const hasProgress = (draft: MatchDraft) => draft.phases.some((step) => step.status === 'done');

/** A tie is rolled again; the winner leads every phase until they choose otherwise. */
export function applyRoll(draft: MatchDraft, red: number, blue: number): MatchDraft {
  if (hasProgress(draft)) throw new Error('Rolls cannot change once the draft has started');
  if (red === blue) return { ...draft, roll: undefined, rollTies: (draft.rollTies ?? 0) + 1 };
  const winner: DraftSide = red > blue ? 'red' : 'blue';
  return {
    ...draft,
    roll: { red, blue, winner },
    rollTies: undefined,
    choice: undefined,
    phases: buildDraftPhases(draft.rules, firstsForChoice(winner), draft.locks),
    currentStep: 0,
    status: 'drafting',
  };
}

/** The roll winner picks first/second pick or first/second protect+ban. */
export function applyRollChoice(draft: MatchDraft, choice: RollChoice): MatchDraft {
  if (!draft.roll) throw new Error('Roll first: the winner of the roll makes the choice');
  if (hasProgress(draft)) throw new Error('The choice cannot change once the draft has started');
  return {
    ...draft,
    choice,
    phases: buildDraftPhases(draft.rules, firstsForChoice(draft.roll.winner, choice), draft.locks),
    currentStep: 0,
  };
}

/** Fixes the tiebreaker map (it is never part of protects, bans or picks). */
export function setTiebreakerBeatmap(draft: MatchDraft, beatmap_id: number): MatchDraft {
  const locks: DraftLocks = {
    unbannable: draft.locks?.unbannable ?? [],
    unprotectable: draft.locks?.unprotectable ?? [],
    tiebreaker: String(beatmap_id),
  };
  return {
    ...draft,
    locks,
    phases: draft.phases.map((step) => (step.type === 'tiebreaker' ? { ...step, beatmap_id } : step)),
  };
}

function activeStep(draft: MatchDraft): DraftStep | undefined {
  return draft.phases.find((step) => step.status === 'active') ?? draft.phases[draft.currentStep];
}

function advancePhases(phases: DraftStep[], fromIndex: number): DraftStep[] {
  return phases.map((step, i) => {
    if (i === fromIndex) return { ...step, status: 'done' as const };
    if (step.status === 'pending' && i === fromIndex + 1) return { ...step, status: 'active' as const };
    return step;
  });
}

type MapAction = { type: 'protect' | 'ban' | 'pick'; side: DraftSide; beatmap_id: number; slot?: string };

/** Protects can still be picked; double ban / double pick relax the "already used" rule. */
function assertMapAllowed(draft: MatchDraft, action: MapAction) {
  const id = String(action.beatmap_id);
  const ids = (list: DraftEntry[]) => list.map((row) => String(row.beatmap_id));
  const { locks, rules } = draft;
  if (locks?.tiebreaker === id) throw new Error('The tiebreaker is not part of the draft');
  if (action.type === 'protect') {
    if (locks?.unprotectable.includes(id)) throw new Error('This map cannot be protected');
    if ([...ids(draft.protects), ...ids(draft.bans), ...ids(draft.picks)].includes(id)) {
      throw new Error('Beatmap already used in draft');
    }
    return;
  }
  if (action.type === 'ban') {
    if (locks?.unbannable.includes(id)) throw new Error('This map cannot be banned');
    if (ids(draft.protects).includes(id)) throw new Error('A protected map cannot be banned');
    if (ids(draft.picks).includes(id)) throw new Error('Beatmap already used in draft');
    if (ids(draft.bans).includes(id) && !rules.doubleBan) throw new Error('Double ban is not allowed');
    if (wouldExceedSameModStreak(draft.bans, action.slot, rules.maxSameModBanStreak)) {
      throw new Error('Same-mod ban limit reached');
    }
    return;
  }
  if (ids(draft.bans).includes(id)) throw new Error('A banned map cannot be picked');
  if (ids(draft.picks).includes(id) && !rules.doublePick) throw new Error('Double pick is not allowed');
  if (wouldExceedSameModStreak(draft.picks, action.slot, rules.maxSameModPickStreak)) {
    throw new Error('Same-mod pick limit reached');
  }
}

export function applyDraftAction(draft: MatchDraft, action: MapAction): MatchDraft {
  if (draft.status === 'finished') throw new Error('Draft already finished');
  const step = activeStep(draft);
  if (!step || step.type !== action.type) {
    throw new Error(`Expected ${step?.type ?? 'none'} step, got ${action.type}`);
  }
  if (step.side && step.side !== action.side) {
    throw new Error(`Expected side ${step.side}`);
  }
  assertMapAllowed(draft, action);
  const entry: DraftEntry = {
    side: action.side,
    beatmap_id: action.beatmap_id,
    slot: action.slot,
    at: new Date().toISOString(),
  };
  const key = action.type === 'protect' ? 'protects' : action.type === 'ban' ? 'bans' : 'picks';
  return {
    ...draft,
    [key]: [...draft[key], entry],
    phases: advancePhases(draft.phases, step.index),
    currentStep: step.index + 1,
  };
}

/**
 * Referee/manual omit: advance the active protect/ban/pick without recording a map
 * (e.g. timer expired with no captain response). Autoreferee may decide this itself.
 */
export function skipActiveDraftStep(draft: MatchDraft): MatchDraft {
  if (draft.status === 'finished') throw new Error('Draft already finished');
  const step = activeStep(draft);
  if (!step || (step.type !== 'protect' && step.type !== 'ban' && step.type !== 'pick')) {
    throw new Error('Only protect, ban, or pick steps can be skipped');
  }
  const phases = draft.phases.map((phase, i) => {
    if (i === step.index) return { ...phase, status: 'skipped' as const };
    if (phase.status === 'pending' && i === step.index + 1) {
      return { ...phase, status: 'active' as const };
    }
    return phase;
  });
  return {
    ...draft,
    phases,
    currentStep: step.index + 1,
  };
}

export function applyPlayResult(
  draft: MatchDraft,
  winner: DraftSide,
): MatchDraft {
  const step = activeStep(draft);
  if (!step || (step.type !== 'play' && step.type !== 'tiebreaker')) {
    throw new Error('Not in a play step');
  }
  const score = {
    red: draft.score.red + (winner === 'red' ? 1 : 0),
    blue: draft.score.blue + (winner === 'blue' ? 1 : 0),
  };
  const phases = advancePhases(draft.phases, step.index);
  const finished = score.red >= draft.rules.firstTo || score.blue >= draft.rules.firstTo;
  return {
    ...draft,
    score,
    phases,
    currentStep: step.index + 1,
    status: finished ? 'finished' : 'playing',
  };
}

/**
 * Series (async) drafts only define protects, bans and picks: the maps are played later in separate
 * lobbies, so play steps and the tiebreaker are closed without a score. Results live in the series.
 */
export function skipPlaySteps(draft: MatchDraft): MatchDraft {
  let next = draft;
  for (;;) {
    const step = activeStep(next);
    if (!step || (step.type !== 'play' && step.type !== 'tiebreaker') || step.status !== 'active') break;
    next = { ...next, phases: advancePhases(next.phases, step.index), currentStep: step.index + 1 };
  }
  const drafted = next.phases.every((step) => step.status === 'done' || step.status === 'skipped');
  return drafted ? { ...next, status: 'playing' } : next;
}

export function undoLastDraftAction(draft: MatchDraft): MatchDraft {
  const lastDone = [...draft.phases]
    .reverse()
    .find((step) => step.status === 'done' || step.status === 'skipped');
  if (!lastDone) return draft;
  const wasSkipped = lastDone.status === 'skipped';
  const phases = draft.phases.map((step) => {
    if (step.index === lastDone.index) return { ...step, status: 'active' as const };
    if (step.index > lastDone.index && step.status === 'active') return { ...step, status: 'pending' as const };
    return step;
  });
  const strip = <T extends DraftEntry>(list: T[]) => {
    if (wasSkipped) return list;
    if (lastDone.type === 'protect' || lastDone.type === 'ban' || lastDone.type === 'pick') {
      return list.slice(0, -1);
    }
    return list;
  };
  return {
    ...draft,
    phases,
    currentStep: lastDone.index,
    protects: lastDone.type === 'protect' ? strip(draft.protects) : draft.protects,
    bans: lastDone.type === 'ban' ? strip(draft.bans) : draft.bans,
    picks: lastDone.type === 'pick' ? strip(draft.picks) : draft.picks,
    status: 'drafting',
  };
}

export function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function readDraftFromResult(result: unknown): MatchDraft | undefined {
  const draft = asObject(result).draft;
  if (!draft || typeof draft !== 'object') return undefined;
  return draft as MatchDraft;
}

export function writeDraftToResult(result: unknown, draft: MatchDraft): Record<string, unknown> {
  return { ...asObject(result), draft };
}
