import type { SeedingMethod } from './seeding-methods.js';
import { computeSeedingScores } from './seeding-methods.js';
import { rankQualifierStandings, type RankedStanding } from './qualifier-standings.js';
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';

export type QualifierScoringMode = 'best_game' | 'sum' | 'average';

/** One team (or player without team) on one map run. */
export type QualifierRun = { entity: string; map: string; score: number };

export type QualifierPlayer = { player_id: number; team_id: number | null; osu_id: string };

/** Row of `match_scores` of a lobby, used when scores were imported or corrected. */
export type QualifierMatchScore = {
  index: number;
  team_id: number | null;
  score: number;
  details?: unknown;
};

export type QualifierStanding = Omit<RankedStanding, 'osuId'> & {
  /** Only for players that have no team. */
  osuId?: string;
  mapsPlayed: number;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

const teamKey = (id: number) => `team:${id}`;
const playerKey = (osuId: string) => `osu:${osuId}`;

/**
 * Runs of one lobby. Stored match scores win when they cover every map, because staff
 * corrections and imports land there; otherwise the live autoreferee log is used.
 */
export function readLobbyRuns(
  settings: unknown,
  playersByOsuId: ReadonlyMap<string, QualifierPlayer>,
  matchScores: readonly QualifierMatchScore[] = [],
): QualifierRun[] {
  const maps = readLobbySettings(settings).qualifier_maps;
  const log = Array.isArray(maps) ? maps.map(asRecord) : [];
  const runs = new Map<string, QualifierRun>();
  const add = (index: number, entity: string, map: string, score: number) => {
    const key = `${index}|${entity}`;
    const run = runs.get(key);
    if (run) run.score += score;
    else runs.set(key, { entity, map, score });
  };

  const scored = matchScores.filter((row) => row.team_id != null);
  const useStored = scored.length > 0 && new Set(scored.map((row) => row.index)).size >= log.length;
  if (useStored) {
    for (const row of scored) {
      const beatmap = asRecord(row.details).osuBeatmapId ?? log[row.index]?.beatmapId;
      add(row.index, teamKey(row.team_id!), beatmap ? String(beatmap) : `#${row.index}`, row.score);
    }
  }
  log.forEach((map, index) => {
    const name = map.beatmapId ?? map.slot;
    for (const raw of Array.isArray(map.scores) ? map.scores : []) {
      const row = asRecord(raw);
      const osuId = String(row.osuId ?? row.osu_id ?? '');
      if (!osuId) continue;
      const teamId = playersByOsuId.get(osuId)?.team_id;
      if (useStored && teamId != null) continue;
      add(index, teamId != null ? teamKey(teamId) : playerKey(osuId), name ? String(name) : `#${index}`, Number(row.score) || 0);
    }
  });
  return [...runs.values()];
}

type StoredPlayerScore = { index: number; osu_id: string | null; score: number; details?: unknown };

/** Player scores of one lobby: the stored ones, and the live log for those never stored. */
export function readLobbyPlayerRuns(
  settings: unknown,
  stored: readonly StoredPlayerScore[] = [],
): Array<{ player: string; map: string; score: number }> {
  const maps = readLobbySettings(settings).qualifier_maps;
  const log = Array.isArray(maps) ? maps.map(asRecord) : [];
  const runs = new Map<string, { player: string; map: string; score: number }>();
  for (const row of stored) {
    if (!row.osu_id) continue;
    const beatmap = asRecord(row.details).osuBeatmapId ?? log[row.index]?.beatmapId;
    runs.set(`${row.index}|${row.osu_id}`, {
      player: row.osu_id, map: beatmap ? String(beatmap) : `#${row.index}`, score: row.score,
    });
  }
  log.forEach((map, index) => {
    const name = map.beatmapId ?? map.slot;
    for (const raw of Array.isArray(map.scores) ? map.scores : []) {
      const row = asRecord(raw);
      const osuId = String(row.osuId ?? row.osu_id ?? '');
      if (!osuId || runs.has(`${index}|${osuId}`)) continue;
      runs.set(`${index}|${osuId}`, { player: osuId, map: name ? String(name) : `#${index}`, score: Number(row.score) || 0 });
    }
  });
  return [...runs.values()];
}

function combine(scores: number[], mode: QualifierScoringMode): number {
  if (mode === 'best_game') return Math.max(...scores);
  const sum = scores.reduce((total, score) => total + score, 0);
  return mode === 'sum' ? sum : sum / scores.length;
}

/** Score of every entity on each map it played, its attempts already combined. */
export function qualifierMapScores(
  runs: readonly QualifierRun[],
  mode: QualifierScoringMode = 'best_game',
): Map<string, Map<string, number>> {
  const attempts = new Map<string, Map<string, number[]>>();
  for (const run of runs) {
    const byMap = attempts.get(run.entity) ?? new Map<string, number[]>();
    byMap.set(run.map, [...(byMap.get(run.map) ?? []), run.score]);
    attempts.set(run.entity, byMap);
  }
  return new Map([...attempts].map(([entity, byMap]) => [
    entity, new Map([...byMap].map(([map, scores]) => [map, combine(scores, mode)])),
  ]));
}

/**
 * Seeds a whole qualifier round at once: every team is compared on every map against
 * all the others, whatever lobby they played in, and the top N is applied once.
 */
export function rankQualifierRound(input: {
  runs: readonly QualifierRun[];
  seedingMethod: SeedingMethod;
  formulaVersion?: number;
  scoringMode?: QualifierScoringMode;
  topN?: number | null;
  /** Registration seed per team id, the last tiebreaker. */
  seedByTeam?: ReadonlyMap<number, number>;
}): QualifierStanding[] {
  const played = qualifierMapScores(input.runs, input.scoringMode);
  const mapList = [...new Set(input.runs.map((run) => run.map))];
  const scoresByEntity = Object.fromEntries([...played].map(([entity, byMap]) => [
    entity, mapList.map((map) => byMap.get(map) ?? 0),
  ]));

  const ranked = rankQualifierStandings(
    computeSeedingScores({ scoresByEntity }, input.seedingMethod, input.formulaVersion).map((row) => {
      const teamId = row.id.startsWith('team:') ? Number(row.id.slice(5)) : undefined;
      return {
        osuId: row.id,
        teamId,
        score: row.seedingScore,
        averageScore: row.averageScore,
        seed: (teamId != null ? input.seedByTeam?.get(teamId) : undefined) ?? Number.MAX_SAFE_INTEGER,
      };
    }),
    { topN: input.topN ?? undefined },
  );
  return ranked.map(({ osuId: entity, ...row }) => ({
    ...row,
    ...(row.teamId == null ? { osuId: entity.slice(4) } : {}),
    mapsPlayed: played.get(entity)?.size ?? 0,
  }));
}

const DONE = new Set(['finished', 'closed', 'forfeit', 'cancelled']);

/**
 * Seeds are final when staff closed the round, its dates ended, or every team already
 * played and no lobby is still running. Until then the bracket waits.
 */
export function isQualifierRoundFinal(input: {
  closed: boolean;
  roundStatus: unknown;
  lobbies: ReadonlyArray<{ status: unknown; hasRuns: boolean }>;
  teamIds: readonly number[];
  standings: ReadonlyArray<{ teamId?: number }>;
}): boolean {
  if (input.standings.length === 0) return false;
  if (input.closed || input.roundStatus === 'finished' || input.roundStatus === 'completed') return true;
  if (input.lobbies.some((lobby) => lobby.hasRuns && !DONE.has(String(lobby.status ?? '')))) return false;
  const played = new Set(input.standings.map((row) => row.teamId));
  return input.teamIds.length > 0 && input.teamIds.every((id) => played.has(id));
}
