/**
 * GENERATED — do not edit by hand.
 * Source: packages/rules/src/mod-score.ts and packages/contracts/src/fm-rules.ts
 * Regenerate: pnpm autoreferee:codegen-helpers
 */

import { z } from 'zod';

/** One required/optional group of allowed mod-sets for FM composition. */
export const fmRuleGroupSchema = z.object({
  /** Each inner array is an allowed mod combination (sorted/compared as set). Empty = NM. */
  anyOf: z.array(z.array(z.string())).min(1),
  /** Minimum players that must match one of `anyOf`. */
  count: z.number().int().min(0).default(1),
  /** Optional upper bound (defaults to count). */
  max: z.number().int().min(0).optional(),
});

export const fmRulesSchema = z.object({
  requiredGroups: z.array(fmRuleGroupSchema).default([]),
  scope: z.enum(['lobby', 'per_team']).default('per_team'),
  /** Mods that the players have to add up to. A player with mods counts 1, whatever the mods. */
  minMods: z.number().int().min(0).max(32).optional(),
  /** Combinations that count something else: `{ "HDHR": 2 }`. */
  modWeights: z.record(z.number().min(0).max(8)).optional(),
});
export type FmRules = z.infer<typeof fmRulesSchema>;
export type FmRuleGroup = z.infer<typeof fmRuleGroupSchema>;


/** Canonical short mod codes used in rules / multipliers. */
export const MOD_CODE_ALIASES: Record<string, string> = {
  HD: 'HD',
  HIDDEN: 'HD',
  HR: 'HR',
  HARDROCK: 'HR',
  EZ: 'EZ',
  EASY: 'EZ',
  DT: 'DT',
  DOUBLETIME: 'DT',
  HT: 'HT',
  HALFTIME: 'HT',
  FL: 'FL',
  FLASHLIGHT: 'FL',
  NF: 'NF',
  NOFAIL: 'NF',
  SD: 'SD',
  SUDDENDEATH: 'SD',
  SO: 'SO',
  SPUNOUT: 'SO',
  NC: 'NC',
  NIGHTCORE: 'NC',
  FI: 'FI',
  FADEIN: 'FI',
};

export const DEFAULT_MOD_MULTIPLIERS: Record<string, number> = {
  HD: 1.06,
  HR: 1.12,
  EZ: 1.0,
  DT: 1.0,
  HT: 1.0,
  FL: 1.12,
  NF: 1.0,
  SD: 1.0,
  NC: 1.0,
};

export function normalizeModCode(raw: string): string {
  const key = raw.replace(/^\+/, '').trim().toUpperCase();
  return MOD_CODE_ALIASES[key] ?? key;
}

export function normalizeModList(mods: string[]): string[] {
  const out: string[] = [];
  for (const mod of mods) {
    const code = normalizeModCode(mod);
    if (!code || code === 'NM' || code === 'NONE' || code === 'FREEMOD' || code === 'FM') continue;
    if (!out.includes(code)) out.push(code);
  }
  return out.sort();
}

/** Extract mod acronyms from osu! API shapes (string | number | { acronym }), then normalize. */
export function normalizeModsFromUnknown(mods: unknown): string[] {
  if (!mods || !Array.isArray(mods)) return [];
  const raw: string[] = [];
  for (const entry of mods) {
    if (typeof entry === 'string' && entry.trim()) {
      raw.push(entry.trim());
      continue;
    }
    if (typeof entry === 'number' && Number.isFinite(entry)) {
      raw.push(String(entry));
      continue;
    }
    if (entry && typeof entry === 'object' && 'acronym' in entry) {
      const acronym = (entry as { acronym?: unknown }).acronym;
      if (typeof acronym === 'string' && acronym.trim()) raw.push(acronym.trim());
    }
  }
  return normalizeModList(raw);
}

export const modMultipliersSchema = z.record(z.number().positive());

export type ModMultipliers = z.infer<typeof modMultipliersSchema>;

/** Mods of a rule key: `HD`, `Hidden`, `EZHD`, `EZ+HD`. */
export function modCombination(key: string): string[] {
  if (/[^A-Za-z]/.test(key.trim())) return normalizeModList(key.split(/[^A-Za-z]+/));
  const code = normalizeModCode(key);
  return normalizeModList(MOD_CODE_ALIASES[code] || code.length % 2 ? [code] : code.match(/../g) ?? []);
}

/**
 * Apply configured multipliers to a raw score (product of per-mod factors). A combination
 * (`EZHD`) counts instead of its mods. Unknown mods use factor 1. Empty mods (NM) → raw unchanged.
 */
export function applyModMultipliers(
  rawScore: number,
  mods: string[],
  multipliers: ModMultipliers = DEFAULT_MOD_MULTIPLIERS,
): number {
  let pending = normalizeModList(mods);
  let factor = 1;
  const rules = Object.entries(multipliers)
    .map(([key, value]) => ({ mods: modCombination(key), value }))
    .sort((a, b) => b.mods.length - a.mods.length);
  for (const rule of rules) {
    if (!rule.mods.length || !rule.mods.every((mod) => pending.includes(mod))) continue;
    factor *= rule.value;
    pending = pending.filter((mod) => !rule.mods.includes(mod));
  }
  // Rounded down, as the streaming client does. The margin keeps float noise (650000 × 1.4) whole.
  return Math.floor(rawScore * factor + 1e-6);
}

/** Alias used by import / docs. */
export const scoreWithMods = applyModMultipliers;

/**
 * `player_scores.accuracy` as a percent (97.34). The column stores percent × 10,000 (973400);
 * older rows also hold the bare percent (97) or percent × 100 (9734, manual scores). A plain
 * fraction (0.9734) is accepted too.
 */
export function storedAccuracyPercent(stored: number | null | undefined): number | null {
  if (stored == null || !Number.isFinite(stored)) return null;
  if (stored <= 1) return stored * 100;
  if (stored <= 100) return stored;
  return stored <= 10_000 ? stored / 100 : stored / 10_000;
}

export type RankingMetric = 'score' | 'accuracy' | 'combo' | 'scorev2';

/** Collapse spaces/underscores so `score_v2`, `ScoreV2` and `scorev2` match. */
export function normalizeWinConditionKey(raw: string): string {
  return raw.replace(/[\s_]+/g, '').toLowerCase();
}

function winConditionKind(raw: string): RankingMetric {
  const key = normalizeWinConditionKey(raw);
  if (key === '1' || key === 'accuracy' || key === 'acc') return 'accuracy';
  if (key === '2' || key === 'combo') return 'combo';
  if (key === '3' || key === 'scorev2') return 'scorev2';
  return 'score';
}

export function rankingMetricFromWinCondition(raw: string): RankingMetric {
  return winConditionKind(raw);
}

/** Bancho `!mp set` scoremode label from edition/ranking win-condition storage. */
export function banchoMpWinCondition(raw: string): 'Score' | 'Accuracy' | 'Combo' | 'ScoreV2' {
  const kind = winConditionKind(raw);
  if (kind === 'accuracy') return 'Accuracy';
  if (kind === 'combo') return 'Combo';
  if (kind === 'scorev2') return 'ScoreV2';
  return 'Score';
}

/**
 * Lobby ranking value for Score / Acc / Combo / ScoreV2.
 * Missing or invalid metric → **0**.
 */
export function rankingValueFromPlayerLine(
  metric: RankingMetric,
  line: { score?: number; accuracy?: number; maxCombo?: number },
): number {
  if (metric === 'accuracy') {
    const accuracy = line.accuracy;
    if (typeof accuracy !== 'number' || !Number.isFinite(accuracy)) return 0;
    const fraction = (storedAccuracyPercent(accuracy) ?? 0) / 100;
    return Math.round(fraction * 1_000_000);
  }
  if (metric === 'combo') {
    const combo = line.maxCombo;
    return typeof combo === 'number' && Number.isFinite(combo) ? Math.max(0, Math.round(combo)) : 0;
  }
  const score = line.score;
  return typeof score === 'number' && Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0;
}

const KNOWN_MODS = new Set(Object.values(MOD_CODE_ALIASES));

/** Mods that do not say what a player plays: a forced NF never breaks "one HD". */
const NEUTRAL_MODS = ['NF', 'SD', 'SO'];

function playedMods(mods: string[], keep: readonly string[] = []): string[] {
  return normalizeModList(mods)
    .filter((mod) => KNOWN_MODS.has(mod) && (keep.includes(mod) || !NEUTRAL_MODS.includes(mod)));
}

function modsMatchSet(playerMods: string[], required: string[]): boolean {
  const b = normalizeModList(required);
  const a = playedMods(playerMods, b);
  if (a.length !== b.length) return false;
  return a.every((mod, i) => mod === b[i]);
}

function playerMatchesAnyOf(playerMods: string[], anyOf: string[][]): boolean {
  return anyOf.some((combo) => modsMatchSet(playerMods, combo));
}

export type FmPlayer = {
  mods: string[];
  team?: string;
};

export type FmValidationResult = {
  ok: boolean;
  detail?: string;
};

function validateGroups(
  players: FmPlayer[],
  groups: FmRuleGroup[],
): FmValidationResult {
  const used = new Set<number>();
  for (const group of groups) {
    const max = group.max ?? group.count;
    const matches: number[] = [];
    players.forEach((player, index) => {
      if (used.has(index)) return;
      if (playerMatchesAnyOf(player.mods, group.anyOf)) matches.push(index);
    });
    if (matches.length < group.count) {
      return {
        ok: false,
        detail: `FM need ${group.count}× [${group.anyOf.map((c) => c.join('+') || 'NM').join('|')}], have ${matches.length}`,
      };
    }
    const take = matches.slice(0, max);
    for (const index of take.slice(0, group.count)) used.add(index);
    // Optional extras up to max also consume slots so they don't satisfy another group incorrectly
    for (const index of take) used.add(index);
  }
  return { ok: true };
}

/** How much the mods of a player count towards `minMods`. */
export function fmModCount(mods: string[], weights: Record<string, number> = {}): number {
  const played = playedMods(mods);
  if (!played.length) return 0;
  const key = played.join('+');
  return Object.entries(weights).find(([combo]) => modCombination(combo).join('+') === key)?.[1] ?? 1;
}

function validateRoster(players: FmPlayer[], rules: FmRules): FmValidationResult {
  const min = rules.minMods ?? 0;
  const total = players.reduce((sum, player) => sum + fmModCount(player.mods, rules.modWeights), 0);
  if (total < min) return { ok: false, detail: `FM need ${min} mods, have ${total}` };
  return validateGroups(players, rules.requiredGroups);
}

/** Validate freemod composition against configured groups. */
export function validateFmRules(
  players: FmPlayer[],
  rules: FmRules,
): FmValidationResult {
  if (!rules.requiredGroups.length && !rules.minMods) return { ok: true };
  if (rules.scope === 'per_team') {
    const teams = new Map<string, FmPlayer[]>();
    for (const player of players) {
      const key = player.team ?? '_';
      const list = teams.get(key) ?? [];
      list.push(player);
      teams.set(key, list);
    }
    for (const [team, roster] of teams) {
      const result = validateRoster(roster, rules);
      if (!result.ok) {
        return { ok: false, detail: `team ${team}: ${result.detail}` };
      }
    }
    return { ok: true };
  }
  return validateRoster(players, rules);
}
