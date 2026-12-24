/** Beatmap stats as they are played: base values with the slot's mods, in the edition's game mode. Pure. */
import { modsFromSlot } from './mappool-slots.js';

export type Gamemode = 'osu' | 'taiko' | 'fruits' | 'mania';

/** Mode argument of `!mp map`. */
const GAMEMODE_INDEX: Record<Gamemode, number> = { osu: 0, taiko: 1, fruits: 2, mania: 3 };

export function readGamemode(value: unknown): Gamemode | null {
  return typeof value === 'string' && Object.hasOwn(GAMEMODE_INDEX, value) ? value as Gamemode : null;
}

export function gamemodeIndex(value: unknown): number | undefined {
  const gamemode = readGamemode(value);
  return gamemode ? GAMEMODE_INDEX[gamemode] : undefined;
}

/** An osu! map played in another mode, which osu! converts. */
export function isConvertedBeatmap(mapMode: unknown, gamemode: unknown): boolean {
  const mode = readGamemode(gamemode);
  return readGamemode(mapMode) === 'osu' && mode != null && mode !== 'osu';
}

/** Whether a map can be played in the mode: its own one, or any for an osu! map. Unknown modes pass. */
export function canPlayBeatmap(mapMode: unknown, gamemode: unknown): boolean {
  const map = readGamemode(mapMode);
  const mode = readGamemode(gamemode);
  return map == null || mode == null || map === mode || map === 'osu';
}

type Stat = number | string | null;

/** A stat the mode does not have is null. Text that is not a number is kept as it was typed. */
export type PlayedBeatmapStats = {
  bpm: Stat;
  /** Seconds. */
  duration: number | null;
  /** Number of keys, only for maps made for mania (osu! picks them when it converts one). */
  keys: Stat;
  cs: Stat;
  ar: Stat;
  od: Stat;
  hp: Stat;
};

export type DifficultyStat = 'cs' | 'ar' | 'od' | 'hp';

const DIFFICULTY_STATS: Record<Gamemode, readonly DifficultyStat[]> = {
  osu: ['cs', 'ar', 'od', 'hp'],
  taiko: ['od', 'hp'],
  fruits: ['cs', 'ar', 'hp'],
  mania: ['od', 'hp'],
};

/** Difficulty stats that mean something in the mode (osu! when unknown). */
export function difficultyStatsOf(gamemode: unknown): readonly DifficultyStat[] {
  return DIFFICULTY_STATS[readGamemode(gamemode) ?? 'osu'];
}

const round2 = (value: number) => Math.round(value * 100) / 100;

function readStat(source: Record<string, unknown>, ...keys: string[]): Stat {
  const value = keys.map((key) => source[key]).find((item) => item != null && item !== '');
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : value;
}

const change = (value: Stat, fn: (value: number) => number): Stat =>
  typeof value === 'number' ? round2(fn(value)) : value;

/** Milliseconds a circle (or fruit) is visible before its hit, and back. */
const arToMs = (ar: number) => (ar <= 5 ? 1800 - 120 * ar : 1950 - 150 * ar);
const msToAr = (ms: number) => (ms >= 1200 ? (1800 - ms) / 120 : (1950 - ms) / 150);

/** Milliseconds of the best hit window: `base - step * OD`. */
const HIT_WINDOW = { osu: { base: 80, step: 6 }, taiko: { base: 50, step: 3 } };

/**
 * Applies the slot's mods to the base stats saved in `metadata`. HR/EZ change CS/AR/OD/HP;
 * DT/NC/HT change the speed, and with it BPM, length, AR and OD. In mania the mods change the hit
 * window but not the OD, which stays as the map has it.
 */
export function playedBeatmapStats(
  metadata: Record<string, unknown>,
  slot?: string | null,
  slotMods?: unknown,
  gamemode?: unknown,
): PlayedBeatmapStats {
  const mode = readGamemode(gamemode) ?? 'osu';
  const mods = modsFromSlot(slot, slotMods);
  const rate = mods.includes('DT') || mods.includes('NC') ? 1.5 : mods.includes('HT') ? 0.75 : 1;
  const difficulty = (value: number, hardRock = 1.4) => {
    if (mods.includes('HR')) return Math.min(10, value * hardRock);
    return mods.includes('EZ') ? value * 0.5 : value;
  };
  const overall = (value: number) => {
    if (mode === 'mania') return value;
    const od = difficulty(value);
    if (rate === 1) return od;
    const { base, step } = mode === 'taiko' ? HIT_WINDOW.taiko : HIT_WINDOW.osu;
    return (base - (base - step * od) / rate) / step;
  };
  const played: Record<DifficultyStat, Stat> = {
    cs: change(readStat(metadata, 'cs'), (value) => difficulty(value, 1.3)),
    ar: change(readStat(metadata, 'ar'), (value) => (
      rate === 1 ? difficulty(value) : msToAr(arToMs(difficulty(value)) / rate)
    )),
    od: change(readStat(metadata, 'od'), overall),
    hp: change(readStat(metadata, 'hp'), (value) => difficulty(value)),
  };
  const shown = difficultyStatsOf(mode);
  const only = (stat: DifficultyStat) => (shown.includes(stat) ? played[stat] : null);
  const duration = readStat(metadata, 'duration', 'totalLength', 'total_length');
  return {
    bpm: change(readStat(metadata, 'bpm', 'BPM'), (value) => value * rate),
    duration: typeof duration === 'number' ? duration / rate : null,
    keys: mode === 'mania' && !isConvertedBeatmap(metadata.mode, mode) ? readStat(metadata, 'cs') : null,
    cs: only('cs'),
    ar: only('ar'),
    od: only('od'),
    hp: only('hp'),
  };
}
