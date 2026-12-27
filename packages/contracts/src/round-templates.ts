/**
 * Round templates shared by the division form, the round dialogs and the
 * automatic round creation when a division is created.
 */
import type { z } from 'zod';
import type { roundCodeSchema } from './competition.js';

export type RoundCode = z.infer<typeof roundCodeSchema>;

/** Winner-side bracket codes ordered from the biggest round to the final. */
export const BRACKET_ROUND_CODES = ['ro64', 'ro32', 'ro16', 'qf', 'sf', 'f'] as const satisfies readonly RoundCode[];

/** Every selectable stage/bracket code on the division form, in display order. */
export const DIVISION_ROUND_CODE_OPTIONS = [
  'qualifiers',
  'groups',
  ...BRACKET_ROUND_CODES,
  'gf',
] as const satisfies readonly RoundCode[];

/** Bracket size used when a division has no capacity yet (Round of 16 up to the Final). */
export const DEFAULT_BRACKET_CAPACITY = 16;

/** Default codes when staff does not pick any on create. */
export const DEFAULT_ENABLED_ROUND_CODES: RoundCode[] = ['ro16', 'qf', 'sf', 'f'];

const ROUND_LABELS: Record<RoundCode, string> = {
  qualifiers: 'Qualifiers',
  groups: 'Groups',
  ro64: 'Round of 64',
  ro32: 'Round of 32',
  ro16: 'Round of 16',
  qf: 'Quarterfinals',
  sf: 'Semifinals',
  f: 'Finals',
  gf: 'Grand finals',
};

const BRACKET_CAPACITY_BY_CODE: Partial<Record<RoundCode, number>> = {
  ro64: 64,
  ro32: 32,
  ro16: 16,
  qf: 8,
  sf: 4,
  f: 2,
  gf: 2,
};

export function roundCodeLabel(code: RoundCode): string {
  return ROUND_LABELS[code];
}

export function roundTypeForCode(code: string): 'qualifiers' | 'groups' | 'bracket' {
  if (code === 'qualifiers') return 'qualifiers';
  if (code === 'groups') return 'groups';
  return 'bracket';
}

export function roundFormatForCode(code: string): string {
  if (code === 'qualifiers') return 'qualifier';
  return 'team_match';
}

/**
 * Winner-side bracket codes needed for `capacity` teams: the number of rounds is
 * `ceil(log2(capacity))`, clamped to the codes that exist (Round of 64 up to Finals).
 */
export function bracketRoundCodes(capacity?: number | null): RoundCode[] {
  const size = capacity && Number.isFinite(capacity) && capacity >= 2 ? Math.floor(capacity) : DEFAULT_BRACKET_CAPACITY;
  const rounds = Math.min(BRACKET_ROUND_CODES.length, Math.max(1, Math.ceil(Math.log2(size))));
  return BRACKET_ROUND_CODES.slice(BRACKET_ROUND_CODES.length - rounds);
}

/** Largest bracket capacity implied by the selected codes (Ro32 → 32). */
export function capacityFromEnabledCodes(codes: readonly string[]): number | null {
  let max = 0;
  for (const code of codes) {
    const size = BRACKET_CAPACITY_BY_CODE[code as RoundCode];
    if (size != null && size > max) max = size;
  }
  return max > 0 ? max : null;
}

export type PlannedRound = {
  name: string;
  settings: Record<string, unknown>;
};

export type DivisionRoundPlanInput = {
  /** Explicit codes staff enabled for this division (order does not matter). */
  enabledCodes: readonly RoundCode[];
  bracketType: 'single' | 'double';
  /** Teams the group stage sends straight to the losers bracket. */
  losersEntrants?: number;
};

function isRoundCode(value: string): value is RoundCode {
  return value in ROUND_LABELS;
}

/** Normalize and order enabled codes for planning. */
export function normalizeEnabledRoundCodes(raw: unknown): RoundCode[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<RoundCode>();
  const codes: RoundCode[] = [];
  for (const entry of raw) {
    const value = String(entry);
    if (!isRoundCode(value) || seen.has(value)) continue;
    seen.add(value);
    codes.push(value);
  }
  return DIVISION_ROUND_CODE_OPTIONS.filter((code) => seen.has(code));
}

export type LosersRoundLayout = {
  /**
   * - `entry`: direct entrants, or the first winners losers, play each other.
   * - `drop`: survivors meet the losers of winners round `dropFrom`.
   * - `internal`: survivors of the previous drop play each other.
   */
  kind: 'entry' | 'drop' | 'internal';
  matches: number;
  /** Winners round (0-based) whose losers arrive here. */
  dropFrom: number | null;
  /**
   * Winners round (0-based) played on the same dates and mappool. A value equal to
   * the number of winners rounds means the grand final stage.
   */
  stage: number;
};

/**
 * Shape of the losers bracket for `2 ** winnersRounds` teams on the winners side and
 * `directEntrants` teams that start in losers. Every round leaves exactly as many
 * survivors as the next winners round drops, so no match ever gets a third team.
 */
export function losersBracketLayout(winnersRounds: number, directEntrants = 0): LosersRoundLayout[] {
  const field = 2 ** winnersRounds;
  const layout: LosersRoundLayout[] = [];
  let firstDrop = 0;
  if (directEntrants > 0) {
    const entrants = Math.max(field / 2, 2 ** Math.ceil(Math.log2(directEntrants)));
    for (let count = entrants; count > field / 2; count /= 2) {
      layout.push({ kind: 'entry', matches: count / 2, dropFrom: null, stage: 0 });
    }
  } else {
    // Two teams: the loser of the only winners match goes straight to the grand final.
    if (winnersRounds < 2) return layout;
    layout.push({ kind: 'entry', matches: field / 4, dropFrom: 0, stage: 1 });
    firstDrop = 1;
  }
  for (let r = firstDrop; r < winnersRounds; r += 1) {
    const matches = field / 2 ** (r + 1);
    layout.push({ kind: 'drop', matches, dropFrom: r, stage: r + 1 });
    if (matches > 1) layout.push({ kind: 'internal', matches: matches / 2, dropFrom: null, stage: r + 1 });
  }
  return layout;
}

/**
 * Losers rounds (`lr1`, `lr2`…) for the given winner codes. `stageCode` is the
 * winners round each one shares mappool, best of and dates with.
 */
function planLosersRounds(
  winner: readonly RoundCode[],
  hasGrandFinal: boolean,
  losersEntrants: number,
): PlannedRound[] {
  const stages: RoundCode[] = hasGrandFinal ? [...winner, 'gf'] : [...winner];
  const layout = losersBracketLayout(winner.length, losersEntrants);
  const stageOf = (round: LosersRoundLayout) => stages[Math.min(round.stage, stages.length - 1)]!;
  return layout.map((round, i) => {
    const stageCode = stageOf(round);
    const siblings = layout.filter((other) => stageOf(other) === stageCode);
    const suffix = siblings.length > 1 ? ` ${siblings.indexOf(round) + 1}` : '';
    return {
      name: `${roundCodeLabel(stageCode)} · Losers${suffix}`,
      settings: {
        code: `lr${i + 1}`,
        stageCode,
        type: 'bracket',
        side: 'losers',
        enabled: true,
        format: 'team_match',
      },
    };
  });
}

/** Settings that identify a losers round; everything else comes from its stage. */
const LOSERS_IDENTITY_KEYS = ['code', 'stageCode', 'stageOverride', 'type', 'side', 'enabled', 'status'] as const;

/**
 * Settings of a losers round that follows its winners stage: same mappool, best of
 * and rules. Returns `null` when the round has no stage or staff customized it.
 */
export function inheritStageSettings(
  losers: Record<string, unknown>,
  stage: Record<string, unknown>,
): Record<string, unknown> | null {
  if (typeof losers.stageCode !== 'string' || losers.stageOverride === true) return null;
  const next: Record<string, unknown> = { ...stage };
  for (const key of LOSERS_IDENTITY_KEYS) {
    if (losers[key] === undefined) delete next[key];
    else next[key] = losers[key];
  }
  return next;
}

/**
 * Ordered rounds a division starts with: stages first, then the selected winner
 * bracket codes and, for double elimination, the `2 * (winner rounds - 1)` losers rounds
 * (more when teams start in losers).
 */
export function planDivisionRounds(input: DivisionRoundPlanInput): PlannedRound[] {
  const enabled = new Set(normalizeEnabledRoundCodes([...input.enabledCodes]));
  if (enabled.size === 0) {
    for (const code of DEFAULT_ENABLED_ROUND_CODES) enabled.add(code);
  }

  const planned: PlannedRound[] = [];
  const stage = (code: RoundCode): PlannedRound => ({
    name: roundCodeLabel(code),
    settings: { code, type: roundTypeForCode(code), enabled: true, format: roundFormatForCode(code) },
  });

  if (enabled.has('qualifiers')) planned.push(stage('qualifiers'));
  if (enabled.has('groups')) planned.push(stage('groups'));

  const winner = BRACKET_ROUND_CODES.filter((code) => enabled.has(code));
  for (const code of winner) planned.push(stage(code));
  if (enabled.has('gf')) planned.push(stage('gf'));

  if (input.bracketType === 'double') {
    planned.push(...planLosersRounds(winner, enabled.has('gf'), input.losersEntrants ?? 0));
  }
  return planned;
}

/** True when `code` is an auto losers-bracket code (`lr1`, `lr2`, …). */
export function isLosersRoundCode(code: string | null | undefined): boolean {
  if (!code) return false;
  return /^lr\d+$/i.test(code.trim());
}
