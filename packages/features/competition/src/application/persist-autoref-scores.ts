import type { AuditWriter } from '@osutourney/audit';
import { applyModMultipliers, DEFAULT_MOD_MULTIPLIERS, type ModMultipliers } from '@osutourney/rules/mod-score';
import type { CompetitionRepository } from '../domain/index.js';
import { rankQualifierRound, readLobbyRuns, type QualifierStanding } from '../domain/qualifier-round.js';
import { seedingMethodSchema } from '@osutourney/contracts/competition';
import { readLobbySettings } from '@osutourney/contracts/lobby-settings';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

/** `player_scores.accuracy` keeps the percent × 10,000. */
export function storedAccuracy(accuracy: number | undefined): number | null {
  if (accuracy === undefined) return null;
  return Math.round(accuracy <= 1 ? accuracy * 1_000_000 : accuracy * 10_000);
}

/** Multipliers of the match, with the ones of the played map (osu! beatmap id) over them. */
export function resolveModMultipliers(
  source: Record<string, unknown> | undefined,
  beatmapId?: number | string | null,
): ModMultipliers {
  const settings = readLobbySettings(source);
  const matchRules = asRecord(settings.match_rules);
  const map = beatmapId != null ? asRecord(matchRules.mapMultipliers)[String(beatmapId)] : undefined;
  const out: ModMultipliers = { ...DEFAULT_MOD_MULTIPLIERS };
  for (const level of [settings.modMultipliers ?? matchRules.modMultipliers, map]) {
    if (Array.isArray(level)) continue;
    for (const [key, value] of Object.entries(asRecord(level))) {
      if (typeof value === 'number' && value > 0) out[key] = value;
    }
  }
  return out;
}

export type AutorefMapScore = {
  osuId: string;
  score: number;
  rawScore?: number;
  mods?: string[];
  team?: string;
  username?: string;
  disconnected?: boolean;
  /** Percent as osu! sends it (a 0–1 fraction). */
  accuracy?: number;
  maxCombo?: number;
  statistics?: Record<string, unknown>;
};

/**
 * Persist adjusted scores from `@osutourney/autoreferee` `score` events.
 * Accumulates qualifier totals and upserts match/player scores when possible.
 */
export async function persistAutorefMapScores(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  input: {
    mapScores?: AutorefMapScore[];
    slot?: string;
    beatmapId?: string;
    /** The osu! game the scores come from, for audit. */
    game?: { id?: string; startedAt?: string; finishedAt?: string };
    red?: number;
    blue?: number;
  },
  actor?: string,
) {
  const lobby = await repo.getLobby(lobbyId);
  if (!lobby) return;
  const settings = readLobbySettings(lobby.settings);
  const totals = asRecord(settings.qualifier_totals) as Record<string, number>;
  const maps = Array.isArray(settings.qualifier_maps) ? [...settings.qualifier_maps as unknown[]] : [];
  const mapIndex = maps.length;

  if (input.mapScores?.length) {
    for (const row of input.mapScores) {
      totals[row.osuId] = (totals[row.osuId] ?? 0) + row.score;
    }
    maps.push({
      slot: input.slot ?? null,
      beatmapId: input.beatmapId ?? null,
      scores: input.mapScores,
      game: input.game ?? null,
      at: new Date().toISOString(),
    });
  }

  await repo.patchLobbySettings(lobbyId, {
    qualifier_totals: totals,
    qualifier_maps: maps,
    last_autoref_score: {
      red: input.red,
      blue: input.blue,
      slot: input.slot,
      beatmapId: input.beatmapId,
    },
  });

  // Mirror import path into match_score / player_score when edition roster resolves.
  if (input.mapScores?.length && typeof lobby.edition_id === 'number') {
    try {
      const match = await repo.ensureMatch(lobbyId);
      if (typeof match.id === 'number') {
        const players = await repo.importPlayers(lobby.edition_id);
        const byOsu = new Map(players.map((p) => [p.osu_id, p]));
        const byTeam = new Map<number, AutorefMapScore[]>();
        for (const row of input.mapScores) {
          const player = byOsu.get(row.osuId);
          if (player?.team_id == null) continue;
          const list = byTeam.get(player.team_id) ?? [];
          list.push(row);
          byTeam.set(player.team_id, list);
        }
        const totalsTeam = [...byTeam.entries()].map(([teamId, rows]) => ({
          teamId,
          rows,
          total: rows.reduce((sum, row) => sum + row.score, 0),
        }));
        const winning = Math.max(0, ...totalsTeam.map((t) => t.total));
        for (const entry of totalsTeam) {
          const matchScore = await repo.upsertMatchScore({
            match_id: match.id,
            beatmap_id: null,
            index: mapIndex,
            team_id: entry.teamId,
            score: entry.total,
            mods: [],
            won: entry.total === winning && winning > 0,
            details: {
              slot: input.slot ?? null,
              osuBeatmapId: input.beatmapId ?? null,
              osuGameId: input.game?.id ?? null,
              startedAt: input.game?.startedAt ?? null,
              finishedAt: input.game?.finishedAt ?? null,
              source: 'autoref',
            },
          });
          if (typeof matchScore.id !== 'number') continue;
          for (const row of entry.rows) {
            const player = byOsu.get(row.osuId);
            if (!player) continue;
            await repo.upsertPlayerScore({
              match_score_id: matchScore.id,
              player_id: player.player_id,
              score: row.score,
              accuracy: storedAccuracy(row.accuracy),
              combo: row.maxCombo ?? null,
              statistics: {
                ...(row.statistics ?? {}),
                rawScore: row.rawScore ?? row.score,
                mods: row.mods ?? [],
                disconnected: row.disconnected ?? false,
                source: 'autoref',
              },
            });
          }
        }
      }
    } catch (error) {
      // Roster/match upsert is best-effort alongside settings totals
      console.warn(JSON.stringify({
        service: 'competition',
        level: 'warn',
        message: 'autoref score roster upsert failed',
        lobbyId,
        error: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  await audit({
    actor_id: actor,
    action: 'lobby.autoref-score',
    entityType: 'lobby',
    entityId: String(lobbyId),
    after: {
      slot: input.slot,
      players: input.mapScores?.length ?? 0,
      totals,
    },
    metadata: { edition_id: lobby.edition_id },
  });
}

/**
 * Ranks the teams of a single qualifier lobby so it can show its own result. Seeds and
 * advancement come from the whole round (`syncQualifierRounds`), never from here.
 */
export async function finalizeQualifierStandings(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  opts?: { seedByTeam?: ReadonlyMap<number, number> },
  actor?: string,
): Promise<QualifierStanding[] | undefined> {
  const lobby = await repo.getLobby(lobbyId);
  if (!lobby) return undefined;
  const settings = readLobbySettings(lobby.settings);
  const matchRules = asRecord(settings.match_rules);
  const players = typeof lobby.edition_id === 'number' ? await repo.importPlayers(lobby.edition_id) : [];
  const method = seedingMethodSchema.safeParse(settings.seedingMethod ?? matchRules.seedingMethod);
  const seedingMethod = method.success ? method.data : 'cumulative_score';
  const standings = rankQualifierRound({
    runs: readLobbyRuns(settings, new Map(players.map((player) => [player.osu_id, player]))),
    seedingMethod,
    seedByTeam: opts?.seedByTeam,
  });

  await repo.patchLobbySettings(lobbyId, { standings, seedingMethod });
  await audit({
    actor_id: actor,
    action: 'lobby.qualifier-standings',
    entityType: 'lobby',
    entityId: String(lobbyId),
    after: { standings, seedingMethod },
    metadata: { edition_id: lobby.edition_id },
  });
  return standings;
}

/** Apply shared multipliers (same formula as live autoref). Staff patch afterward is never re-multiplied. */
export function adjustImportedScore(
  raw: number,
  mods: string[],
  multipliers: ModMultipliers,
): number {
  return applyModMultipliers(raw, mods, multipliers);
}
