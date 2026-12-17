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
  if (code === 'groups') return 'play_all';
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

/**
 * Ordered rounds a division starts with: stages first, then the selected winner
 * bracket codes and, for double elimination, one loser round per winner round
 * after the first.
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
    for (let i = 1; i < winner.length; i += 1) {
      planned.push({
        name: `Losers round ${i}`,
        settings: {
          code: `lr${i}`,
          type: 'bracket',
          side: 'losers',
          enabled: true,
          format: 'team_match',
        },
      });
    }
  }
  return planned;
}

/** True when `code` is an auto losers-bracket code (`lr1`, `lr2`, …). */
export function isLosersRoundCode(code: string | null | undefined): boolean {
  if (!code) return false;
  return /^lr\d+$/i.test(code.trim());
}
