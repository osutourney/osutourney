import type { AuditWriter } from '@osutourney/audit';
import {
  advancementSettingsSchema,
  applyModMultipliers,
  DEFAULT_MOD_MULTIPLIERS,
  type ModMultipliers,
} from '@osutourney/contracts';
import type { CompetitionRepository } from '../domain/index.js';
import { rankQualifierStandings } from '../domain/qualifier-standings.js';
import {
  computeSeedingScores,
  type SeedingMethod,
} from '../domain/seeding-methods.js';
import { seedingMethodSchema } from '@osutourney/contracts';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

export function resolveModMultipliers(source: Record<string, unknown> | undefined): ModMultipliers {
  const settings = asRecord(source);
  const matchRules = asRecord(settings.match_rules);
  const raw = settings.modMultipliers ?? matchRules.modMultipliers;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const out: ModMultipliers = { ...DEFAULT_MOD_MULTIPLIERS };
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value === 'number' && value > 0) out[key] = value;
    }
    return out;
  }
  return { ...DEFAULT_MOD_MULTIPLIERS };
}

export type AutorefMapScore = {
  osuId: string;
  score: number;
  rawScore?: number;
  mods?: string[];
  team?: string;
  username?: string;
  disconnected?: boolean;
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
    red?: number;
    blue?: number;
  },
  actor?: string,
) {
  const lobby = await repo.getLobby(lobbyId);
  if (!lobby) return;
  const settings = asRecord(lobby.settings);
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
              accuracy: null,
              combo: null,
              statistics: {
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
 * Rank qualifier lobby by accumulated totals + team seeds; apply top_n advancement.
 * Writes `advancement_result` and, when `lobby.bracket_node_id` exists, seeds
 * `settings.advanced_team_ids` for staff/bracket tooling.
 */
export async function finalizeQualifierStandings(
  repo: CompetitionRepository,
  audit: AuditWriter,
  lobbyId: number,
  opts?: {
    advancement?: { type?: string; topN?: number };
    seedsByOsuId?: Record<string, number>;
    seedingMethod?: SeedingMethod | string;
  },
  actor?: string,
) {
  const lobby = await repo.getLobby(lobbyId);
  if (!lobby) return undefined;
  const settings = asRecord(lobby.settings);
  const matchRules = asRecord(settings.match_rules);
  const totals = asRecord(settings.qualifier_totals) as Record<string, number>;
  const editionId = typeof lobby.edition_id === 'number' ? lobby.edition_id : undefined;

  const players = editionId ? await repo.importPlayers(editionId) : [];
  const byOsu = new Map(players.map((p) => [p.osu_id, p]));

  const methodParsed = seedingMethodSchema.safeParse(
    opts?.seedingMethod
      ?? settings.seedingMethod
      ?? settings.seeding_method
      ?? matchRules.seedingMethod
      ?? matchRules.seeding_method
      ?? 'cumulative_score',
  );
  const seedingMethod: SeedingMethod = methodParsed.success
    ? methodParsed.data
    : 'cumulative_score';

  const maps = Array.isArray(settings.qualifier_maps) ? settings.qualifier_maps : [];
  const scoresByEntity: Record<string, number[]> = {};
  for (const osuId of Object.keys(totals)) {
    scoresByEntity[osuId] = Array.from({ length: maps.length }, () => 0);
  }
  maps.forEach((rawMap, mapIndex) => {
    const map = asRecord(rawMap);
    const scores = Array.isArray(map.scores) ? map.scores : [];
    for (const rawScore of scores) {
      const row = asRecord(rawScore);
      const osuId = String(row.osuId ?? row.osu_id ?? '');
      if (!osuId) continue;
      if (!scoresByEntity[osuId]) {
        scoresByEntity[osuId] = Array.from({ length: maps.length }, () => 0);
      }
      scoresByEntity[osuId]![mapIndex] = Number(row.score) || 0;
    }
  });

  const seeded = maps.length > 0
    ? computeSeedingScores({ scoresByEntity }, seedingMethod)
    : Object.entries(totals).map(([id, score]) => ({
      id,
      seedingScore: Number(score) || 0,
      averageScore: Number(score) || 0,
    }));
  const seededById = new Map(seeded.map((row) => [row.id, row]));

  const entries = [...new Set([
    ...Object.keys(totals),
    ...Object.keys(scoresByEntity),
  ])].map((osuId) => {
    const seededRow = seededById.get(osuId);
    return {
      osuId,
      playerId: byOsu.get(osuId)?.player_id,
      teamId: byOsu.get(osuId)?.team_id ?? undefined,
      score: seededRow?.seedingScore ?? (Number(totals[osuId]) || 0),
      averageScore: seededRow?.averageScore ?? (Number(totals[osuId]) || 0),
      seed: opts?.seedsByOsuId?.[osuId] ?? Number.MAX_SAFE_INTEGER,
    };
  });

  const advancementParsed = advancementSettingsSchema.safeParse(
    opts?.advancement ?? settings.advancement ?? matchRules.advancement ?? {},
  );
  const advancement = advancementParsed.success ? advancementParsed.data : { type: 'none' as const };
  const topN = advancement.type === 'top_n' ? advancement.topN : undefined;

  const standings = rankQualifierStandings(entries, { topN });
  const advancedOsuIds = standings.filter((row) => row.advances).map((row) => row.osuId);
  const advancedTeamIds = [...new Set(
    standings.filter((row) => row.advances && row.teamId != null).map((row) => row.teamId as number),
  )];

  await repo.patchLobbySettings(lobbyId, {
    standings,
    seedingMethod,
    advancement,
    advancement_result: {
      type: advancement.type,
      topN: topN ?? null,
      advanced: advancedOsuIds,
      advanced_team_ids: advancedTeamIds,
      seedingMethod,
    },
    advanced_team_ids: advancedTeamIds,
  });

  await audit({
    actor_id: actor,
    action: 'lobby.qualifier-standings',
    entityType: 'lobby',
    entityId: String(lobbyId),
    after: { standings, advancement, advancedTeamIds, seedingMethod },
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
