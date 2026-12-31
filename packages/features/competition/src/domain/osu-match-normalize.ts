import { normalizeModsFromUnknown } from '@osutourney/rules/mod-score';
import { DomainError } from '@osutourney/domain-kit';

/** Normalize osu! API v2 match score lines (legacy + lazer shapes). */

export type NormalizedOsuScoreLine = {
  userId: string;
  score: number;
  accuracy?: number;
  maxCombo?: number;
  mods: string[];
  passed: boolean;
  team: 'blue' | 'red' | 'none';
  statistics: Record<string, unknown>;
};

export function normalizeOsuMods(mods: unknown): string[] {
  return normalizeModsFromUnknown(mods);
}

export function normalizeOsuStats(statistics: Record<string, unknown> | null | undefined): Record<string, unknown> {
  if (!statistics) return {};
  const num = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  return {
    count300: num(statistics.count_300) ?? num(statistics.great),
    count100: num(statistics.count_100) ?? num(statistics.ok),
    count50: num(statistics.count_50) ?? num(statistics.meh),
    misses: num(statistics.count_miss) ?? num(statistics.miss),
  };
}

export function normalizeOsuMatchTeam(raw: unknown): 'blue' | 'red' | 'none' {
  if (raw == null) return 'none';
  if (typeof raw === 'number') {
    if (raw === 1) return 'blue';
    if (raw === 2) return 'red';
    return 'none';
  }
  const value = String(raw).trim().toLowerCase();
  if (value === 'blue' || value === '1') return 'blue';
  if (value === 'red' || value === '2') return 'red';
  return 'none';
}

export function normalizeOsuScoreLine(line: Record<string, unknown>): NormalizedOsuScoreLine {
  const match = line.match && typeof line.match === 'object'
    ? (line.match as Record<string, unknown>)
    : {};
  const score =
    (typeof line.total_score === 'number' ? line.total_score : undefined)
    ?? (typeof line.legacy_total_score === 'number' ? line.legacy_total_score : undefined)
    ?? (typeof line.score === 'number' ? line.score : 0);
  const passed =
    typeof match.pass === 'boolean' ? match.pass
      : typeof line.passed === 'boolean' ? line.passed
        : typeof line.pass === 'boolean' ? line.pass
          : true;

  return {
    userId: String(line.user_id ?? ''),
    score,
    accuracy: typeof line.accuracy === 'number' ? line.accuracy : undefined,
    maxCombo: typeof line.max_combo === 'number' ? line.max_combo : undefined,
    mods: normalizeOsuMods(line.mods),
    passed,
    team: normalizeOsuMatchTeam(match.team),
    statistics: normalizeOsuStats(line.statistics as Record<string, unknown> | undefined),
  };
}

export type ExtractedOsuGame = {
  gameId: string;
  beatmapId: string;
  /** When osu! says the game started and ended (ISO). */
  startedAt?: string;
  finishedAt?: string;
  scores: NormalizedOsuScoreLine[];
};

/** Extract playable games from osu! API v2 match payloads (`events[].game`). */
export function extractOsuGames(payload: Record<string, unknown>): ExtractedOsuGame[] {
  const events = Array.isArray(payload.events) ? payload.events : [];
  const games: ExtractedOsuGame[] = [];

  for (const raw of events) {
    if (!raw || typeof raw !== 'object') continue;
    const event = raw as Record<string, unknown>;
    const game = event.game as Record<string, unknown> | undefined;
    if (!game) continue;
    const beatmap = game.beatmap as Record<string, unknown> | undefined;
    const beatmapId = String(game.beatmap_id ?? beatmap?.id ?? '');
    if (!beatmapId) continue;
    const scoresRaw = Array.isArray(game.scores) ? game.scores : [];
    games.push({
      gameId: String(game.id ?? ''),
      beatmapId,
      startedAt: typeof game.start_time === 'string' ? game.start_time : undefined,
      finishedAt: typeof game.end_time === 'string' ? game.end_time : undefined,
      scores: scoresRaw
        .filter((score): score is Record<string, unknown> => Boolean(score) && typeof score === 'object')
        .map((score) => normalizeOsuScoreLine(score))
        .filter((score) => score.userId),
    });
  }
  return games;
}

export function extractOsuMatchId(payload: Record<string, unknown>, fallback?: string): string {
  const match = payload.match && typeof payload.match === 'object'
    ? (payload.match as Record<string, unknown>)
    : null;
  const id = match?.id ?? fallback;
  if (id == null || id === '') throw DomainError.invalid('osu match id is required');
  return String(id);
}
